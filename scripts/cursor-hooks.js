#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { isShellSafe } = require('../hooks/rattle-config');

const ROOT = path.resolve(__dirname, '..');
const TEMPLATE_PATH = path.join(ROOT, 'hooks', 'cursor-hooks.json');
const OPEN_RATTLE_HOOK_RE = /[\\/]hooks[\\/]rattle-[\w-]+\.js(?=["'\s]|$)/;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hooksPath(scope = 'user', cwd = process.cwd()) {
  if (scope === 'project') {
    return path.join(cwd, '.cursor', 'hooks.json');
  }
  if (scope === 'user') {
    return path.join(os.homedir(), '.cursor', 'hooks.json');
  }
  throw new Error(`Invalid scope "${scope}": expected "user" or "project"`);
}

function isOpenRattleHook(entry) {
  if (typeof entry === 'string') {
    return OPEN_RATTLE_HOOK_RE.test(entry);
  }
  if (isPlainObject(entry) && typeof entry.command === 'string') {
    return OPEN_RATTLE_HOOK_RE.test(entry.command);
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
  if (typeof command !== 'string') {
    return command;
  }
  const rewritten = command.replace(
    /(node\s+)(?:"(?:\.|OPEN_RATTLE_DIR)\/hooks\/([^"]+)"|'(?:\.|OPEN_RATTLE_DIR)\/hooks\/([^']+)'|(?:\.|OPEN_RATTLE_DIR)\/hooks\/(\S+))/g,
    (_, prefix, dq, sq, bare) => `${prefix}"${rootPosix}/hooks/${dq || sq || bare}"`,
  );
  return rewritten.replace(/OPEN_RATTLE_DIR\/hooks\//g, () => `${rootPosix}/hooks/`);
}

function loadTemplate() {
  const rootPosix = ROOT.replace(/\\/g, '/');
  if (!isShellSafe(rootPosix)) {
    throw new Error(`Checkout path is not shell-safe for Cursor hook installation: ${rootPosix}`);
  }
  const raw = fs.readFileSync(TEMPLATE_PATH, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  if (!isPlainObject(parsed) || !isPlainObject(parsed.hooks)) {
    throw new SyntaxError(`Invalid template format in ${TEMPLATE_PATH}`);
  }
  for (const entries of Object.values(parsed.hooks)) {
    if (!Array.isArray(entries)) {
      continue;
    }
    for (const entry of entries) {
      if (isPlainObject(entry) && typeof entry.command === 'string') {
        entry.command = rewriteHookCommand(entry.command, rootPosix);
      }
    }
  }
  return parsed;
}

function stripOpenRattleEntries(hooksMap) {
  let changed = false;
  for (const event of Object.keys(hooksMap)) {
    const entries = hooksMap[event];
    if (!Array.isArray(entries)) {
      continue;
    }
    const kept = entries.filter((entry) => !isOpenRattleHook(entry));
    if (kept.length !== entries.length) {
      changed = true;
      if (kept.length === 0) {
        delete hooksMap[event];
      } else {
        hooksMap[event] = kept;
      }
    }
  }
  return changed;
}

function install(scope = 'user', cwd = process.cwd()) {
  const targetPath = hooksPath(scope, cwd);
  const template = loadTemplate();
  const existing = readJsonFile(targetPath);
  const config = existing ? { ...existing } : { version: template.version ?? 1, hooks: {} };

  if (config.version === undefined && template.version !== undefined) {
    config.version = template.version;
  }

  const nextHooks = isPlainObject(config.hooks) ? { ...config.hooks } : {};
  stripOpenRattleEntries(nextHooks);

  for (const [event, entries] of Object.entries(template.hooks)) {
    if (!Array.isArray(entries)) {
      continue;
    }
    const current = Array.isArray(nextHooks[event]) ? nextHooks[event] : [];
    nextHooks[event] = [...current, ...entries];
  }

  config.hooks = nextHooks;
  writeJsonAtomic(targetPath, config);
  return { path: targetPath, hooks: config.hooks };
}

function uninstall(scope = 'user', cwd = process.cwd()) {
  const targetPath = hooksPath(scope, cwd);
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

  const extraKeys = Object.keys(config).filter((key) => key !== 'version' && key !== 'hooks');
  const hooksEmpty = Object.keys(nextHooks).length === 0;

  if (hooksEmpty && extraKeys.length === 0) {
    fs.unlinkSync(targetPath);
    return { path: targetPath, changed: true, removed: true };
  }

  config.hooks = nextHooks;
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
    throw new Error('Usage: node scripts/cursor-hooks.js <install|uninstall> [--project]');
  }
  return { action, scope };
}

function main() {
  const { action, scope } = parseCliArgs(process.argv);
  if (action === 'install') {
    const res = install(scope);
    console.log(`Installed open-rattle Cursor hooks in ${res.path}`);
  } else {
    const res = uninstall(scope);
    if (res.removed) {
      console.log(`Removed empty Cursor hooks file ${res.path}`);
    } else if (res.changed) {
      console.log(`Removed open-rattle Cursor hooks from ${res.path}`);
    } else {
      console.log(`No open-rattle Cursor hooks found in ${res.path}`);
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

module.exports = { hooksPath, install, isOpenRattleHook, uninstall };
