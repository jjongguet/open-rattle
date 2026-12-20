'use strict';

const vm = require('vm');
const {
  readMode,
  writeHookOutput,
  readStdinWithFallback,
} = require('./rattle-runtime');
const { getRattleInstructions } = require('./rattle-instructions');

function getExplicitEvent(argv = process.argv) {
  if (!Array.isArray(argv)) return '';
  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i] || '');
    if (arg === '--event' && i + 1 < argv.length) {
      return String(argv[i + 1] || '').trim();
    }
    if (arg.startsWith('--event=')) {
      return arg.slice('--event='.length).trim();
    }
  }
  return '';
}

readStdinWithFallback(1000, (raw) => {
  let data = {};
  if (raw && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') data = parsed;
    } catch {
      data = {};
    }
  }

  const mode = readMode();
  if (!mode || mode === 'off') {
    return;
  }

  const explicitEvent = getExplicitEvent(process.argv);
  const eventName =
    explicitEvent ||
    (data.hook_event_name === 'PreToolUse' ? 'PreToolUse' : 'SubagentStart');
  const cwd = typeof data.cwd === 'string' && data.cwd ? data.cwd : process.cwd();
  const matcher = process.env.OPEN_RATTLE_SUBAGENT_MATCHER;

  if (!matcher) {
    writeHookOutput(eventName, mode, getRattleInstructions(mode, cwd));
    return;
  }

  let re = null;
  try {
    re = new RegExp(matcher, 'i');
  } catch {
    // Invalid regex fails open.
    writeHookOutput(eventName, mode, getRattleInstructions(mode, cwd));
    return;
  }

  const agentType = typeof data.agent_type === 'string' ? data.agent_type.trim() : '';

  if (!agentType) {
    // Missing agent_type fails open.
    writeHookOutput(eventName, mode, getRattleInstructions(mode, cwd));
    return;
  }

  let matched = true;
  try {
    matched = Boolean(vm.runInNewContext('re.test(s)', { re, s: agentType }, { timeout: 100 }));
  } catch {
    // Timeout or evaluation error fails open.
    matched = true;
  }

  if (matched) {
    writeHookOutput(eventName, mode, getRattleInstructions(mode, cwd));
  }
});
