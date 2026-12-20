'use strict';

const { getDefaultMode } = require('./rattle-config');
const {
  isCursor,
  isAntigravity,
  isAntigravityPayload,
  setMode,
  clearMode,
  readMode,
  cursorRulePath,
  cursorRuleNotice,
  formatHookOutput,
  writeOut,
  writeHookOutput,
  readStdinWithFallback,
} = require('./rattle-runtime');
const { getRattleInstructions } = require('./rattle-instructions');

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
  const mode = data.source === 'compact' ? readMode() || 'off' : getDefaultMode();

  if (mode === 'off') {
    clearMode();
    return;
  }

  if (isCursor) {
    const rule = cursorRulePath(process.env, cwd);
    if (rule) {
      writeHookOutput('SessionStart', mode, cursorRuleNotice(rule));
      return;
    }
  }

  setMode(mode);
  const instructions = getRattleInstructions(mode, cwd);
  if (isAntigravity || isAntigravityPayload(data)) {
    writeOut(formatHookOutput('SessionStart', mode, instructions, { isAntigravity: true }));
    return;
  }
  writeHookOutput('SessionStart', mode, instructions);
});
