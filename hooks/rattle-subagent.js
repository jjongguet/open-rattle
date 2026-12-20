'use strict';

const vm = require('vm');
const {
  readMode,
  writeHookOutput,
  readStdinWithFallback,
} = require('./rattle-runtime');
const { getRattleInstructions } = require('./rattle-instructions');

const mode = readMode();
if (!mode || mode === 'off') {
  process.exit(0);
}

const matcher = process.env.OPEN_RATTLE_SUBAGENT_MATCHER;
if (!matcher) {
  writeHookOutput('SubagentStart', mode, getRattleInstructions(mode, process.cwd()));
  process.exit(0);
}

let re = null;
try {
  re = new RegExp(matcher, 'i');
} catch {
  // Invalid regex fails open.
  writeHookOutput('SubagentStart', mode, getRattleInstructions(mode, process.cwd()));
  process.exit(0);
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

  const cwd = typeof data.cwd === 'string' && data.cwd ? data.cwd : process.cwd();
  const agentType = typeof data.agent_type === 'string' ? data.agent_type.trim() : '';

  if (!agentType) {
    // Missing agent_type fails open.
    writeHookOutput('SubagentStart', mode, getRattleInstructions(mode, cwd));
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
    writeHookOutput('SubagentStart', mode, getRattleInstructions(mode, cwd));
  }
});
