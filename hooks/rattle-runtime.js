'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const {
  getClaudeDir,
  getQoderDir,
  readModeFlag,
  writeModeFlag,
} = require('./rattle-config');

const FLAG_FILE = '.open-rattle-active';

function detectHost(env = process.env) {
  const pluginRoot = typeof env.CLAUDE_PLUGIN_ROOT === 'string' ? env.CLAUDE_PLUGIN_ROOT : '';
  const segments = pluginRoot ? pluginRoot.split(/[\\/]+/) : [];
  const isCopilot =
    Boolean(env.COPILOT_PLUGIN_DATA) ||
    (segments.includes('agent-plugins') && pluginRoot.toLowerCase().includes('.vscode'));
  const isCodex = !isCopilot && Boolean(env.PLUGIN_DATA);
  const isQoder = !isCopilot && !isCodex && Boolean(env.QODER_SESSION_ID);
  const isCodeBuddy = !isCopilot && !isCodex && !isQoder && Boolean(env.CODEBUDDY_PLUGIN_ROOT);
  const isCursor = !isCopilot && !isCodex && !isQoder && !isCodeBuddy && Boolean(env.CURSOR_VERSION);

  let host = 'claude';
  let stateDir;
  if (isCopilot) {
    host = 'copilot';
    stateDir = env.COPILOT_PLUGIN_DATA || env.CLAUDE_CONFIG_DIR || getClaudeDir();
  } else if (isCodex) {
    host = 'codex';
    stateDir = env.PLUGIN_DATA;
  } else if (isQoder) {
    host = 'qoder';
    stateDir = env.QODER_CONFIG_DIR || getQoderDir();
  } else if (isCodeBuddy) {
    host = 'codebuddy';
    stateDir = env.CODEBUDDY_CONFIG_DIR || path.join(os.homedir(), '.codebuddy');
  } else if (isCursor) {
    host = 'cursor';
    stateDir = path.join(os.homedir(), '.cursor');
  } else {
    stateDir = env.CLAUDE_CONFIG_DIR || getClaudeDir();
  }

  const statePath = path.join(stateDir, FLAG_FILE);
  const projectDir =
    typeof env.CLAUDE_PROJECT_DIR === 'string' && env.CLAUDE_PROJECT_DIR.trim()
      ? env.CLAUDE_PROJECT_DIR
      : '';
  const projectStatePath = projectDir
    ? path.join(
        stateDir,
        'open-rattle-modes',
        crypto.createHash('sha256').update(path.normalize(projectDir)).digest('hex')
      )
    : null;

  return {
    host,
    isCopilot,
    isCodex,
    isQoder,
    isCodeBuddy,
    isCursor,
    stateDir,
    statePath,
    projectDir,
    projectStatePath,
  };
}

const currentHost = detectHost(process.env);
const {
  isCopilot,
  isCodex,
  isQoder,
  isCodeBuddy,
  isCursor,
  stateDir,
  statePath,
  projectStatePath,
} = currentHost;

function unlinkSafe(filePath) {
  if (!filePath) return;
  try {
    fs.unlinkSync(filePath);
  } catch (err) {
    if (!err || err.code !== 'ENOENT') {
      // ignore missing/unremovable state flags
    }
  }
}

function setMode(mode) {
  if (projectStatePath) {
    writeModeFlag(projectStatePath, mode);
  }
  return writeModeFlag(statePath, mode);
}

function clearMode() {
  unlinkSafe(projectStatePath);
  unlinkSafe(statePath);
}

function readMode() {
  return readModeFlag(projectStatePath || statePath);
}

function cursorRulePath(env = process.env, cwd = process.cwd()) {
  const root = env.CURSOR_PROJECT_DIR || cwd;
  const candidate = path.join(root, '.cursor', 'rules', 'open-rattle.mdc');
  try {
    if (fs.statSync(candidate).isFile()) {
      return candidate;
    }
  } catch {
    return null;
  }
  return null;
}

function cursorRuleNotice(rule) {
  return `open-rattle: project rule ${rule} is active and takes precedence over dynamic hook injection.`;
}

function writeOut(text) {
  if (typeof text !== 'string' || text.length === 0) return;
  fs.writeSync(1, text);
}

function formatHookOutput(event, mode, context = '', hostInfo = currentHost) {
  const text = typeof context === 'string' ? context : '';
  if (hostInfo.isCopilot) {
    if (event === 'SessionStart') {
      return JSON.stringify({ additionalContext: text });
    }
    return JSON.stringify({});
  }
  if (hostInfo.isCodex || hostInfo.isQoder || hostInfo.isCodeBuddy) {
    return JSON.stringify({
      hookSpecificOutput: {
        hookEventName: event,
        additionalContext: text,
      },
    });
  }
  if (hostInfo.isCursor) {
    if (!text) return '';
    const payload = { additional_context: text };
    if (event === 'UserPromptSubmit' || event === 'beforeSubmitPrompt') {
      payload.continue = true;
    }
    return JSON.stringify(payload);
  }
  // Native Claude
  if (event === 'SubagentStart') {
    return JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'SubagentStart',
        additionalContext: text,
      },
    });
  }
  return text;
}

function writeHookOutput(event, mode, context = '') {
  const formatted = formatHookOutput(event, mode, context, currentHost);
  if (formatted) {
    writeOut(formatted);
  }
}

function readStdinWithFallback(timeoutMs = 1000, cb = () => {}) {
  let done = false;
  let input = '';
  let timer = null;

  const finish = () => {
    if (done) return;
    done = true;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    const clean = input.startsWith('\uFEFF') ? input.slice(1) : input;
    try {
      cb(clean);
    } finally {
      process.exit(0);
    }
  };

  try {
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      if (done) return;
      input += chunk;
    });
    process.stdin.on('end', finish);
    process.stdin.on('error', finish);
    process.stdin.resume();
  } catch {
    finish();
    return;
  }

  // Intentionally ref'd timeout so Windows PowerShell never hangs waiting on stdin.
  timer = setTimeout(finish, timeoutMs);
}

module.exports = {
  FLAG_FILE,
  detectHost,
  isCopilot,
  isCodex,
  isQoder,
  isCodeBuddy,
  isCursor,
  stateDir,
  statePath,
  projectStatePath,
  setMode,
  clearMode,
  readMode,
  cursorRulePath,
  cursorRuleNotice,
  writeOut,
  formatHookOutput,
  writeHookOutput,
  readStdinWithFallback,
};
