'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const DEFAULT_MODE = 'full';
const RUNTIME_MODES = ['off', 'lite', 'full', 'strict'];
const MAX_MODE_BYTES = 64;

const utf8FatalDecoder = new TextDecoder('utf-8', { fatal: true });

function normalizeMode(mode) {
  if (typeof mode !== 'string') return null;
  const normalized = mode.trim().toLowerCase();
  return RUNTIME_MODES.includes(normalized) ? normalized : null;
}

function getConfigDir() {
  if (process.env.XDG_CONFIG_HOME) {
    return path.join(process.env.XDG_CONFIG_HOME, 'open-rattle');
  }
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'open-rattle');
  }
  return path.join(os.homedir(), '.config', 'open-rattle');
}

function getConfigPath() {
  return path.join(getConfigDir(), 'config.json');
}

function getStateDir() {
  if (process.env.OPEN_RATTLE_STATE_DIR) {
    return process.env.OPEN_RATTLE_STATE_DIR;
  }
  if (process.env.XDG_STATE_HOME) {
    return path.join(process.env.XDG_STATE_HOME, 'open-rattle');
  }
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(localAppData, 'open-rattle');
  }
  return path.join(os.homedir(), '.local', 'state', 'open-rattle');
}

function getClaudeDir() {
  return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
}

function getQoderDir() {
  return process.env.QODER_CONFIG_DIR || path.join(os.homedir(), '.qoder');
}

function stripBom(text) {
  return text.startsWith('\uFEFF') ? text.slice(1) : text;
}

function makeConfigError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function parseConfigBuffer(buf) {
  let decoded;
  try {
    decoded = utf8FatalDecoder.decode(buf);
  } catch {
    throw makeConfigError('OPEN_RATTLE_CONFIG_INVALID', 'open-rattle config is not valid UTF-8');
  }
  const clean = stripBom(decoded);
  let parsed;
  try {
    parsed = JSON.parse(clean);
  } catch {
    throw makeConfigError('OPEN_RATTLE_CONFIG_INVALID', 'open-rattle config is not valid JSON');
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw makeConfigError('OPEN_RATTLE_CONFIG_INVALID', 'open-rattle config must be a JSON object');
  }
  return parsed;
}

function readConfigObjectSafe() {
  const configPath = getConfigPath();
  try {
    const buf = fs.readFileSync(configPath);
    return parseConfigBuffer(buf);
  } catch {
    return {};
  }
}

function parseBooleanEnv(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  if (v === '1' || v === 'true' || v === 'yes' || v === 'on') return true;
  if (v === '0' || v === 'false' || v === 'no' || v === 'off') return false;
  return null;
}

function getDefaultMode() {
  const envMode = normalizeMode(process.env.OPEN_RATTLE_DEFAULT_MODE);
  if (envMode) return envMode;
  const cfg = readConfigObjectSafe();
  const cfgMode = normalizeMode(cfg.defaultMode || cfg.default_mode);
  return cfgMode || DEFAULT_MODE;
}

function getQuietStartup() {
  const envVal = parseBooleanEnv(process.env.OPEN_RATTLE_QUIET_STARTUP);
  if (envVal !== null) return envVal;
  const cfg = readConfigObjectSafe();
  return typeof cfg.quietStartup === 'boolean' ? cfg.quietStartup : false;
}

function getHideStatus() {
  const envVal = parseBooleanEnv(process.env.OPEN_RATTLE_HIDE_STATUS);
  if (envVal !== null) return envVal;
  const cfg = readConfigObjectSafe();
  return typeof cfg.hideStatus === 'boolean' ? cfg.hideStatus : false;
}

function readModeFlag(file) {
  if (!file || typeof file !== 'string') return null;
  let lstat;
  try {
    lstat = fs.lstatSync(file);
  } catch {
    return null;
  }
  if (!lstat.isFile() || lstat.size > MAX_MODE_BYTES) return null;

  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
  let fd;
  try {
    fd = fs.openSync(file, flags);
    const fstat = fs.fstatSync(fd);
    if (!fstat.isFile() || fstat.size > MAX_MODE_BYTES) return null;
    const buf = Buffer.allocUnsafe(MAX_MODE_BYTES + 1);
    const bytesRead = fs.readSync(fd, buf, 0, MAX_MODE_BYTES + 1, 0);
    if (bytesRead > MAX_MODE_BYTES) return null;
    const text = stripBom(buf.subarray(0, bytesRead).toString('utf8'));
    return normalizeMode(text);
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close failure
      }
    }
  }
}

function writeFileAtomic(filePath, content, mode = 0o600) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  let fd;
  try {
    fd = fs.openSync(tmpPath, 'wx', mode);
    fs.writeFileSync(fd, content, 'utf8');
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close failure
      }
    }
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }
}

function writeModeFlag(file, mode) {
  const normalized = normalizeMode(mode);
  if (!normalized) {
    throw makeConfigError('OPEN_RATTLE_INVALID_MODE', `Invalid open-rattle mode: ${String(mode)}`);
  }
  writeFileAtomic(file, `${normalized}\n`, 0o600);
  return normalized;
}

function writeDefaultMode(mode) {
  const normalized = normalizeMode(mode);
  if (!normalized) {
    throw makeConfigError('OPEN_RATTLE_INVALID_MODE', `Invalid open-rattle mode: ${String(mode)}`);
  }

  const configPath = getConfigPath();
  let exists = false;
  try {
    fs.lstatSync(configPath);
    exists = true;
  } catch (err) {
    if (err && err.code !== 'ENOENT') throw err;
  }

  if (!exists) {
    const payload = `${JSON.stringify({ defaultMode: normalized }, null, 2)}\n`;
    writeFileAtomic(configPath, payload, 0o600);
    return normalized;
  }

  let targetPath;
  try {
    targetPath = fs.realpathSync.native(configPath);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      // Dangling symlink or missing target
      const payload = `${JSON.stringify({ defaultMode: normalized }, null, 2)}\n`;
      writeFileAtomic(configPath, payload, 0o600);
      return normalized;
    }
    throw err;
  }

  const st = fs.lstatSync(targetPath);
  if (!st.isFile()) {
    throw makeConfigError('OPEN_RATTLE_CONFIG_INVALID', 'open-rattle config path is not a regular file');
  }
  if (st.nlink > 1) {
    throw makeConfigError('OPEN_RATTLE_CONFIG_HARDLINK', 'Refusing to update hardlinked open-rattle config');
  }

  const buf = fs.readFileSync(targetPath);
  const existing = parseConfigBuffer(buf);
  const next = { ...existing, defaultMode: normalized };
  const payload = `${JSON.stringify(next, null, 2)}\n`;

  const tmpPath = `${targetPath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  let copied = false;
  try {
    if (process.platform !== 'win32') {
      try {
        execFileSync('cp', ['-p', targetPath, tmpPath], { stdio: 'ignore' });
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (copied) {
      fs.writeFileSync(tmpPath, payload, 'utf8');
    } else {
      const fd = fs.openSync(tmpPath, 'wx', 0o600);
      try {
        fs.writeFileSync(fd, payload, 'utf8');
      } finally {
        fs.closeSync(fd);
      }
      if (process.platform !== 'win32') {
        try {
          fs.chmodSync(tmpPath, st.mode & 0o777);
        } catch {
          // best effort
        }
      }
    }
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }

  return normalized;
}

function isDeactivationCommand(text) {
  if (typeof text !== 'string') return false;
  const cleaned = text.trim().toLowerCase().replace(/[.!?\s]+$/g, '');
  return cleaned === 'stop open-rattle' || cleaned === 'stop rattle' || cleaned === 'normal mode';
}

function isShellSafe(p) {
  return typeof p === 'string' && p.length > 0 && /^[A-Za-z0-9 _.\-:/\\~]+$/.test(p);
}

module.exports = {
  DEFAULT_MODE,
  RUNTIME_MODES,
  MAX_MODE_BYTES,
  normalizeMode,
  getConfigDir,
  getConfigPath,
  getStateDir,
  getClaudeDir,
  getQoderDir,
  getDefaultMode,
  getQuietStartup,
  getHideStatus,
  readModeFlag,
  writeModeFlag,
  writeDefaultMode,
  isDeactivationCommand,
  isShellSafe,
};
