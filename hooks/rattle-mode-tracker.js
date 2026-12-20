'use strict';

const {
  RUNTIME_MODES,
  normalizeMode,
  getDefaultMode,
  writeDefaultMode,
  isDeactivationCommand,
} = require('./rattle-config');
const {
  isCodex,
  isQoder,
  isCursor,
  isGemini,
  setMode,
  clearMode,
  readMode,
  cursorRulePath,
  cursorRuleNotice,
  writeHookOutput,
  readStdinWithFallback,
} = require('./rattle-runtime');
const { getRattleInstructions } = require('./rattle-instructions');

const MODE_CMD_RE = /^[/@$](?:open-rattle(?::open-rattle)?|rattle)(?:[ \t]+([^\r\n]*))?(?:\r?\n|$)/i;

function maybeAppendInstructions(header, mode, cwd, includeInstructions) {
  if (!includeInstructions || !mode || mode === 'off') return header;
  return `${header}\n\n${getRattleInstructions(mode, cwd)}`;
}

readStdinWithFallback(1000, (raw) => {
  let data = {};
  if (raw && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') data = parsed;
    } catch {
      return;
    }
  }

  const prompt =
    typeof data.prompt === 'string'
      ? data.prompt
      : typeof data.user_prompt === 'string'
        ? data.user_prompt
        : '';
  const cwd = typeof data.cwd === 'string' && data.cwd ? data.cwd : process.cwd();
  const eventName = isGemini ? 'BeforeAgent' : 'UserPromptSubmit';
  const trimmed = prompt.trim();

  if (!trimmed) {
    if (isQoder && !readMode()) {
      const def = getDefaultMode();
      if (def === 'off') {
        clearMode();
        return;
      }
      setMode(def);
      writeHookOutput(eventName, def, getRattleInstructions(def, cwd));
    }
    return;
  }

  // Standalone deactivation: "stop open-rattle", "stop rattle", "normal mode"
  if (isDeactivationCommand(trimmed)) {
    clearMode();
    writeHookOutput(eventName, 'off', 'OPEN-RATTLE MODE OFF');
    return;
  }

  const match = trimmed.match(MODE_CMD_RE);
  if (!match) {
    // Qoder has no SessionStart event: initialize default mode on first prompt.
    if (isQoder && !readMode()) {
      const def = getDefaultMode();
      if (def === 'off') {
        clearMode();
        return;
      }
      setMode(def);
      writeHookOutput(eventName, def, getRattleInstructions(def, cwd));
    }
    return;
  }

  if (isCursor) {
    const rule = cursorRulePath(process.env, cwd);
    if (rule) {
      writeHookOutput(eventName, readMode() || 'off', cursorRuleNotice(rule));
      return;
    }
  }

  const wasUninitializedQoder = isQoder && !readMode();
  const shouldIncludeInstructions = isCodex || isCursor || isGemini || wasUninitializedQoder;
  const arg = (match[1] || '').trim().toLowerCase();

  // Bare /open-rattle
  if (!arg) {
    const current = readMode();
    if (!current || current === 'off') {
      const next = getDefaultMode();
      if (next === 'off') {
        clearMode();
        writeHookOutput(eventName, 'off', 'OPEN-RATTLE MODE OFF');
        return;
      }
      setMode(next);
      writeHookOutput(
        eventName,
        next,
        maybeAppendInstructions(
          `OPEN-RATTLE MODE ACTIVE — level: ${next}`,
          next,
          cwd,
          shouldIncludeInstructions
        )
      );
      return;
    }
    writeHookOutput(
      eventName,
      current,
      maybeAppendInstructions(
        `OPEN-RATTLE MODE ACTIVE — level: ${current}`,
        current,
        cwd,
        wasUninitializedQoder
      )
    );
    return;
  }

  // /open-rattle default <mode>
  if (arg === 'default' || arg.startsWith('default ')) {
    const target = arg.slice('default'.length).trim();
    if (!target) {
      const currentDefault = getDefaultMode();
      const activeMode = readMode() || currentDefault;
      writeHookOutput(
        eventName,
        activeMode,
        maybeAppendInstructions(
          `OPEN-RATTLE DEFAULT MODE — level: ${currentDefault}`,
          activeMode,
          cwd,
          wasUninitializedQoder && activeMode !== 'off'
        )
      );
      return;
    }

    const normalized = normalizeMode(target);
    if (!normalized) {
      writeHookOutput(
        eventName,
        readMode() || 'off',
        `Unknown open-rattle default mode "${target}". Expected: ${RUNTIME_MODES.join(' | ')}.`
      );
      return;
    }

    try {
      writeDefaultMode(normalized);
    } catch (err) {
      const code = err && err.code ? ` (${err.code})` : '';
      writeHookOutput(
        eventName,
        readMode() || 'off',
        `Failed to save open-rattle default mode${code}: ${err ? err.message : 'unknown error'}`
      );
      return;
    }

    if (normalized === 'off') {
      clearMode();
      writeHookOutput(eventName, 'off', 'OPEN-RATTLE DEFAULT MODE SET — level: off');
      return;
    }
    setMode(normalized);
    writeHookOutput(
      eventName,
      normalized,
      maybeAppendInstructions(
        `OPEN-RATTLE DEFAULT MODE SET — level: ${normalized}`,
        normalized,
        cwd,
        shouldIncludeInstructions
      )
    );
    return;
  }

  // /open-rattle lite|full|strict|off
  const nextMode = normalizeMode(arg);
  if (nextMode) {
    if (nextMode === 'off') {
      clearMode();
      writeHookOutput(eventName, 'off', 'OPEN-RATTLE MODE OFF');
      return;
    }
    setMode(nextMode);
    writeHookOutput(
      eventName,
      nextMode,
      maybeAppendInstructions(
        `OPEN-RATTLE MODE ACTIVE — level: ${nextMode}`,
        nextMode,
        cwd,
        shouldIncludeInstructions
      )
    );
    return;
  }

  // Unknown sub-argument
  writeHookOutput(
    eventName,
    readMode() || 'off',
    `Unknown open-rattle argument "${arg}". Usage: /open-rattle [lite|full|strict|off|default <mode>].`
  );
});
