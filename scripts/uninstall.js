#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { getConfigPath, getStateDir } = require('../hooks/rattle-config');
const cursorHooks = require('./cursor-hooks');
const geminiHooks = require('./gemini-hooks');

const OPENCODE_SHIM_MARKER = '// Installed by open-rattle';

function envDir(name, fallback) {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : fallback;
}

function getOpenCodeShimPaths() {
  const xdgConfigHome = envDir('XDG_CONFIG_HOME', path.join(os.homedir(), '.config'));
  const pluginsDir = path.join(xdgConfigHome, 'opencode', 'plugins');
  return [
    path.join(pluginsDir, 'open-rattle.js'),
    path.join(pluginsDir, 'open-rattle.mjs'),
  ];
}

function getTargets() {
  const home = os.homedir();
  const claudeDir = envDir('CLAUDE_CONFIG_DIR', path.join(home, '.claude'));
  const cursorDir = path.join(home, '.cursor');
  const qoderDir = envDir('QODER_CONFIG_DIR', path.join(home, '.qoder'));
  const codebuddyDir = envDir('CODEBUDDY_CONFIG_DIR', path.join(home, '.codebuddy'));
  const xdgConfigHome = envDir('XDG_CONFIG_HOME', path.join(home, '.config'));
  const geminiDir = envDir('GEMINI_CLI_HOME', path.join(home, '.gemini'));

  return [
    path.join(claudeDir, '.open-rattle-active'),
    path.join(claudeDir, 'open-rattle-modes'),
    path.join(cursorDir, '.open-rattle-active'),
    path.join(cursorDir, 'open-rattle-modes'),
    path.join(qoderDir, '.open-rattle-active'),
    path.join(codebuddyDir, '.open-rattle-active'),
    path.join(codebuddyDir, 'open-rattle-modes'),
    path.join(geminiDir, '.open-rattle-active'),
    path.join(xdgConfigHome, 'opencode', '.open-rattle-active'),
    getConfigPath(),
    path.join(getStateDir(), 'stop-state'),
  ];
}

function pathExists(target) {
  try {
    fs.lstatSync(target);
    return true;
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return false;
    }
    throw err;
  }
}

function uninstall() {
  const removed = [];

  for (const target of getTargets()) {
    if (!pathExists(target)) {
      continue;
    }
    fs.rmSync(target, { recursive: true, force: true });
    removed.push(target);
    console.log(`Removed: ${target}`);
  }

  for (const opencodeShim of getOpenCodeShimPaths()) {
    try {
      const stat = fs.lstatSync(opencodeShim);
      if (stat.isFile()) {
        const content = fs.readFileSync(opencodeShim, 'utf8');
        if (content.includes(OPENCODE_SHIM_MARKER)) {
          fs.rmSync(opencodeShim, { force: true });
          removed.push(opencodeShim);
          console.log(`Removed: ${opencodeShim}`);
        }
      }
    } catch (err) {
      if (!err || err.code !== 'ENOENT') {
        throw err;
      }
    }
  }

  try {
    const res = cursorHooks.uninstall('user');
    if (res.removed) {
      removed.push(res.path);
      console.log(`Removed: ${res.path}`);
    } else if (res.changed) {
      console.log(`Updated: ${res.path}`);
    }
  } catch (err) {
    if (err instanceof SyntaxError) {
      console.warn(`Warning: could not parse Cursor hooks file, leaving untouched: ${err.message}`);
    } else {
      throw err;
    }
  }

  try {
    const res = geminiHooks.uninstall('user');
    if (res.removed) {
      removed.push(res.path);
      console.log(`Removed: ${res.path}`);
    } else if (res.changed) {
      console.log(`Updated: ${res.path}`);
    }
  } catch (err) {
    if (err instanceof SyntaxError) {
      console.warn(`Warning: could not parse Gemini settings file, leaving untouched: ${err.message}`);
    } else {
      throw err;
    }
  }

  const binLink = path.join(envDir('OPEN_RATTLE_BIN_DIR', path.join(os.homedir(), '.local', 'bin')), 'open-rattle');
  try {
    const stat = fs.lstatSync(binLink);
    if (stat.isSymbolicLink()) {
      const target = fs.readlinkSync(binLink);
      if (target.includes('open-rattle')) {
        fs.unlinkSync(binLink);
        removed.push(binLink);
        console.log(`Removed: ${binLink}`);
      }
    }
  } catch (err) {
    if (!err || err.code !== 'ENOENT') {
      throw err;
    }
  }

  if (removed.length === 0) {
    console.log('No open-rattle external state files found.');
  }
}

if (require.main === module) {
  try {
    uninstall();
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  }
}

module.exports = { getTargets, uninstall };
