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
const EXPLICIT_HOSTS = new Set([
  'claude',
  'codex',
  'cursor',
  'copilot',
  'antigravity',
  'gemini',
  'qoder',
  'codebuddy',
]);

function getExplicitHost(argv = process.argv) {
  if (!Array.isArray(argv)) return '';
  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i] || '');
    if (arg === '--host' && i + 1 < argv.length) {
      const val = String(argv[i + 1] || '').trim().toLowerCase();
      if (EXPLICIT_HOSTS.has(val)) return val;
    } else if (arg.startsWith('--host=')) {
      const val = arg.slice('--host='.length).trim().toLowerCase();
      if (EXPLICIT_HOSTS.has(val)) return val;
    }
  }
  return '';
}

function isAntigravityPayload(payload) {
  return Boolean(
    payload &&
      typeof payload === 'object' &&
      (payload.conversationId ||
        payload.workspacePaths ||
        payload.artifactDirectoryPath ||
        payload.toolCall ||
        payload.terminationReason)
  );
}

function detectHost(env = process.env, argv = process.argv) {
  const explicit = getExplicitHost(argv);
  const pluginRoot = typeof env.CLAUDE_PLUGIN_ROOT === 'string' ? env.CLAUDE_PLUGIN_ROOT : '';
  const segments = pluginRoot ? pluginRoot.split(/[\\/]+/) : [];
  const isCopilot =
    explicit === 'copilot' ||
    (!explicit &&
      (Boolean(env.COPILOT_PLUGIN_DATA) ||
        env.COPILOT_CLI === '1' ||
        Boolean(env.COPILOT_HOOK_DIR) ||
        Boolean(env.COPILOT_PLUGIN_ROOT) ||
        (segments.includes('agent-plugins') && pluginRoot.toLowerCase().includes('.vscode'))));
  const isCodex =
    explicit === 'codex' ||
    (!explicit &&
      !isCopilot &&
      (Boolean(env.PLUGIN_DATA) ||
        Boolean(env.CODEX_MANAGED_BY_NPM) ||
        Boolean(env.CODEX_MANAGED_PACKAGE_ROOT)));
  const isQoder =
    explicit === 'qoder' ||
    (!explicit && !isCopilot && !isCodex && (Boolean(env.QODER_SESSION_ID) || Boolean(env.QODER_PLUGIN_ROOT)));
  const isCodeBuddy =
    explicit === 'codebuddy' ||
    (!explicit && !isCopilot && !isCodex && !isQoder && Boolean(env.CODEBUDDY_PLUGIN_ROOT));
  const isCursor =
    explicit === 'cursor' ||
    (!explicit && !isCopilot && !isCodex && !isQoder && !isCodeBuddy && Boolean(env.CURSOR_VERSION));
  const isAntigravity = explicit === 'antigravity';
  const isGemini = explicit === 'gemini';

  const explicitStateDir =
    typeof env.OPEN_RATTLE_STATE_DIR === 'string' && env.OPEN_RATTLE_STATE_DIR.trim()
      ? env.OPEN_RATTLE_STATE_DIR.trim()
      : '';

  let host = 'claude';
  let stateDir;
  if (isCopilot) {
    host = 'copilot';
    stateDir = explicitStateDir || env.COPILOT_PLUGIN_DATA || env.COPILOT_HOME || env.CLAUDE_CONFIG_DIR || getClaudeDir();
  } else if (isCodex) {
    host = 'codex';
    stateDir = explicitStateDir || env.PLUGIN_DATA || path.join(os.homedir(), '.codex');
  } else if (isQoder) {
    host = 'qoder';
    stateDir = explicitStateDir || env.QODER_CONFIG_DIR || getQoderDir();
  } else if (isCodeBuddy) {
    host = 'codebuddy';
    stateDir = explicitStateDir || env.CODEBUDDY_CONFIG_DIR || path.join(os.homedir(), '.codebuddy');
  } else if (isCursor) {
    host = 'cursor';
    stateDir = explicitStateDir || path.join(os.homedir(), '.cursor');
  } else if (isAntigravity) {
    host = 'antigravity';
    stateDir = explicitStateDir || path.join(os.homedir(), '.gemini', 'antigravity-cli');
  } else if (isGemini) {
    host = 'gemini';
    stateDir = explicitStateDir || env.GEMINI_CLI_HOME || path.join(os.homedir(), '.gemini');
  } else {
    stateDir = explicitStateDir || env.CLAUDE_CONFIG_DIR || getClaudeDir();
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
    isAntigravity,
    isGemini,
    stateDir,
    statePath,
    projectDir,
    projectStatePath,
  };
}

const currentHost = detectHost(process.env, process.argv);
const {
  isCopilot,
  isCodex,
  isQoder,
  isCodeBuddy,
  isCursor,
  isAntigravity,
  isGemini,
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
  if (hostInfo.isAntigravity) {
    if (!text) return JSON.stringify({});
    return JSON.stringify({
      injectSteps: [{ systemMessage: { systemMessage: text } }],
    });
  }
  if (hostInfo.isGemini) {
    return JSON.stringify({
      hookSpecificOutput: {
        hookEventName: event,
        additionalContext: text,
      },
    });
  }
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
  getExplicitHost,
  isAntigravityPayload,
  detectHost,
  isCopilot,
  isCodex,
  isQoder,
  isCodeBuddy,
  isCursor,
  isAntigravity,
  isGemini,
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
