#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { isShellSafe } = require('../hooks/rattle-config');

const ROOT = path.resolve(__dirname, '..');
const TEMPLATE_PATH = path.join(ROOT, 'hooks', 'gemini-hooks.json');
const OPEN_RATTLE_HOOK_RE = /[\\/]hooks[\\/]rattle-[\w-]+\.js(?=["'\s]|$)/;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function settingsPath(scope = 'user', cwd = process.cwd(), env = process.env) {
  if (scope === 'project') {
    return path.join(cwd, '.gemini', 'settings.json');
  }
  if (scope === 'user') {
    const geminiHome =
      typeof env.GEMINI_CLI_HOME === 'string' && env.GEMINI_CLI_HOME.trim()
        ? env.GEMINI_CLI_HOME.trim()
        : path.join(os.homedir(), '.gemini');
    return path.join(geminiHome, 'settings.json');
  }
  throw new Error(`Invalid scope "${scope}": expected "user" or "project"`);
}

function isOpenRattleHookEntry(entry) {
  if (!isPlainObject(entry)) return false;
  if (typeof entry.command === 'string' && OPEN_RATTLE_HOOK_RE.test(entry.command)) {
    return true;
  }
  if (Array.isArray(entry.hooks)) {
    return entry.hooks.some(
      (h) => isPlainObject(h) && typeof h.command === 'string' && OPEN_RATTLE_HOOK_RE.test(h.command)
    );
  }
  return false;
}

function readJsonFile(filePath) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return null;
    }
    throw err;
  }

  const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
  if (!isPlainObject(parsed)) {
    throw new SyntaxError(`Expected top-level JSON object in ${filePath}`);
  }
  if (parsed.hooks !== undefined && !isPlainObject(parsed.hooks)) {
    throw new SyntaxError(`Expected "hooks" to be a JSON object in ${filePath}`);
  }
  return parsed;
}

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `.${path.basename(filePath)}.${process.pid}.tmp`);
  try {
    fs.writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup errors
    }
    throw err;
  }
}

function rewriteHookCommand(command, rootPosix) {
  if (typeof command !== 'string') return command;
  return command.replace(
    /(node\s+)(?:"\.\/hooks\/([^"]+)"|'\.\/hooks\/([^']+)'|\.\/hooks\/(\S+))/g,
    (_, prefix, dq, sq, bare) => `${prefix}"${rootPosix}/hooks/${dq || sq || bare}"`
  );
}

function loadTemplate() {
  const rootPosix = ROOT.replace(/\\/g, '/');
  if (!isShellSafe(rootPosix)) {
    throw new Error(`Checkout path is not shell-safe for Gemini hook installation: ${rootPosix}`);
  }
  const raw = fs.readFileSync(TEMPLATE_PATH, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  if (!isPlainObject(parsed) || !isPlainObject(parsed.hooks)) {
    throw new SyntaxError(`Invalid template format in ${TEMPLATE_PATH}`);
  }
  for (const groups of Object.values(parsed.hooks)) {
    if (!Array.isArray(groups)) continue;
    for (const group of groups) {
      if (!isPlainObject(group)) continue;
      if (typeof group.command === 'string') {
        group.command = rewriteHookCommand(group.command, rootPosix);
      }
      if (Array.isArray(group.hooks)) {
        for (const h of group.hooks) {
          if (isPlainObject(h) && typeof h.command === 'string') {
            h.command = rewriteHookCommand(h.command, rootPosix);
          }
        }
      }
    }
  }
  return parsed;
}

function stripOpenRattleEntries(hooksMap) {
  let changed = false;
  for (const event of Object.keys(hooksMap)) {
    const entries = hooksMap[event];
    if (!Array.isArray(entries)) continue;
    let eventChanged = false;
    const kept = [];
    for (const entry of entries) {
      if (isPlainObject(entry) && Array.isArray(entry.hooks)) {
        const subKept = entry.hooks.filter(
          (h) => !(isPlainObject(h) && typeof h.command === 'string' && OPEN_RATTLE_HOOK_RE.test(h.command))
        );
        if (subKept.length !== entry.hooks.length) {
          eventChanged = true;
          changed = true;
          if (subKept.length > 0) {
            kept.push({ ...entry, hooks: subKept });
          }
          continue;
        }
      } else if (isOpenRattleHookEntry(entry)) {
        eventChanged = true;
        changed = true;
        continue;
      }
      kept.push(entry);
    }
    if (eventChanged) {
      if (kept.length === 0) {
        delete hooksMap[event];
      } else {
        hooksMap[event] = kept;
      }
    }
  }
  return changed;
}

function install(scope = 'user', cwd = process.cwd(), env = process.env) {
  const targetPath = settingsPath(scope, cwd, env);
  const template = loadTemplate();
  const existing = readJsonFile(targetPath);
  const config = existing ? { ...existing } : {};

  const nextHooks = isPlainObject(config.hooks) ? { ...config.hooks } : {};
  stripOpenRattleEntries(nextHooks);

  for (const [event, entries] of Object.entries(template.hooks)) {
    if (!Array.isArray(entries)) continue;
    const current = Array.isArray(nextHooks[event]) ? nextHooks[event] : [];
    nextHooks[event] = [...current, ...entries];
  }

  config.hooks = nextHooks;
  writeJsonAtomic(targetPath, config);
  return { path: targetPath, hooks: config.hooks };
}

function uninstall(scope = 'user', cwd = process.cwd(), env = process.env) {
  const targetPath = settingsPath(scope, cwd, env);
  const existing = readJsonFile(targetPath);
  if (existing === null) {
    return { path: targetPath, changed: false, removed: false };
  }

  const config = { ...existing };
  const nextHooks = isPlainObject(config.hooks) ? { ...config.hooks } : {};
  const changed = isPlainObject(config.hooks) ? stripOpenRattleEntries(nextHooks) : false;

  if (!changed) {
    return { path: targetPath, changed: false, removed: false };
  }

  if (Object.keys(nextHooks).length === 0) {
    delete config.hooks;
  } else {
    config.hooks = nextHooks;
  }

  if (Object.keys(config).length === 0) {
    fs.unlinkSync(targetPath);
    return { path: targetPath, changed: true, removed: true };
  }

  writeJsonAtomic(targetPath, config);
  return { path: targetPath, changed: true, removed: false };
}

function parseCliArgs(argv) {
  const args = argv.slice(2);
  let action = null;
  let scope = 'user';

  for (const arg of args) {
    if (arg === '--project') {
      scope = 'project';
    } else if (action === null && (arg === 'install' || arg === 'uninstall')) {
      action = arg;
    } else {
      throw new Error(`Unexpected argument: ${arg}`);
    }
  }

  if (action === null) {
    throw new Error('Usage: node scripts/gemini-hooks.js <install|uninstall> [--project]');
  }
  return { action, scope };
}

function main() {
  const { action, scope } = parseCliArgs(process.argv);
  if (action === 'install') {
    const res = install(scope);
    console.log(`Installed open-rattle Gemini CLI hooks in ${res.path}`);
  } else {
    const res = uninstall(scope);
    if (res.removed) {
      console.log(`Removed empty Gemini settings file ${res.path}`);
    } else if (res.changed) {
      console.log(`Removed open-rattle Gemini CLI hooks from ${res.path}`);
    } else {
      console.log(`No open-rattle Gemini CLI hooks found in ${res.path}`);
    }
  }
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  }
}

module.exports = { settingsPath, install, isOpenRattleHookEntry, uninstall };
