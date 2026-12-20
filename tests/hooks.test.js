'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const HOOKS_DIR = path.join(ROOT, 'hooks');
const ACTIVATE_SCRIPT = path.join(HOOKS_DIR, 'rattle-activate.js');
const TRACKER_SCRIPT = path.join(HOOKS_DIR, 'rattle-mode-tracker.js');
const SUBAGENT_SCRIPT = path.join(HOOKS_DIR, 'rattle-subagent.js');
const STATUSLINE_SCRIPT = path.join(HOOKS_DIR, 'rattle-statusline.sh');

const {
  getDefaultMode,
  writeDefaultMode,
  getConfigPath,
  isDeactivationCommand,
  readModeFlag,
  writeModeFlag,
} = require(path.join(HOOKS_DIR, 'rattle-config.js'));
const { detectHost, formatHookOutput } = require(path.join(HOOKS_DIR, 'rattle-runtime.js'));
const { filterSkillBodyForMode } = require(path.join(HOOKS_DIR, 'rattle-instructions.js'));

const HOST_ENV_KEYS = [
  'COPILOT_PLUGIN_DATA',
  'COPILOT_CLI',
  'COPILOT_HOOK_DIR',
  'COPILOT_PLUGIN_ROOT',
  'COPILOT_HOME',
  'CODEX_MANAGED_BY_NPM',
  'CODEX_MANAGED_PACKAGE_ROOT',
  'CLAUDE_PLUGIN_ROOT',
  'PLUGIN_DATA',
  'QODER_SESSION_ID',
  'QODER_CONFIG_DIR',
  'CODEBUDDY_PLUGIN_ROOT',
  'CODEBUDDY_CONFIG_DIR',
  'CURSOR_VERSION',
  'CURSOR_PROJECT_DIR',
  'CLAUDE_CONFIG_DIR',
  'CLAUDE_PROJECT_DIR',
  'XDG_CONFIG_HOME',
  'XDG_STATE_HOME',
  'OPEN_RATTLE_STATE_DIR',
  'OPEN_RATTLE_DEFAULT_MODE',
  'OPEN_RATTLE_MODE',
  'OPEN_RATTLE_BYPASS',
  'OPEN_RATTLE_GUARD',
  'OPEN_RATTLE_ENSURES',
  'OPEN_RATTLE_SUBAGENT_MATCHER',
  'OPEN_RATTLE_QUIET_STARTUP',
  'OPEN_RATTLE_HIDE_STATUS',
];

function makeBaseEnv(tempRoot, overrides = {}) {
  const env = { ...process.env };
  for (const key of HOST_ENV_KEYS) {
    delete env[key];
  }
  env.HOME = tempRoot;
  env.USERPROFILE = tempRoot;
  env.XDG_CONFIG_HOME = path.join(tempRoot, 'xdg-config');
  env.XDG_STATE_HOME = path.join(tempRoot, 'xdg-state');
  env.CLAUDE_CONFIG_DIR = path.join(tempRoot, 'claude-config');
  env.QODER_CONFIG_DIR = path.join(tempRoot, 'qoder-config');
  env.CODEBUDDY_CONFIG_DIR = path.join(tempRoot, 'codebuddy-config');
  return { ...env, ...overrides };
}

function makeTempDir(prefix = 'open-rattle-hooks-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanupTempDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
}

function runHook(scriptPath, stdinText, env, cwd) {
  const res = spawnSync(process.execPath, [scriptPath], {
    input: stdinText,
    env,
    cwd: cwd || ROOT,
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(res.error, undefined, `hook spawn failed: ${res.error}`);
  return res;
}

function withEnv(overrides, fn) {
  const saved = {};
  for (const key of Object.keys(overrides)) {
    saved[key] = process.env[key];
    if (overrides[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = overrides[key];
    }
  }
  try {
    return fn();
  } finally {
    for (const key of Object.keys(saved)) {
      if (saved[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = saved[key];
      }
    }
  }
}

test('detectHost respects priority order across all supported hosts', () => {
  const copilotData = detectHost({
    COPILOT_PLUGIN_DATA: '/tmp/copilot-data',
    PLUGIN_DATA: '/tmp/codex-data',
    QODER_SESSION_ID: 'q-1',
    CODEBUDDY_PLUGIN_ROOT: '/tmp/cb',
    CURSOR_VERSION: '1.0.0',
  });
  assert.equal(copilotData.host, 'copilot');
  assert.equal(copilotData.isCopilot, true);
  assert.equal(copilotData.isCodex, false);
  assert.equal(copilotData.stateDir, '/tmp/copilot-data');

  const vscodeCopilot = detectHost({
    CLAUDE_PLUGIN_ROOT: '/Users/dev/.vscode/extensions/agent-plugins/open-rattle',
    CLAUDE_CONFIG_DIR: '/tmp/claude-fallback',
    PLUGIN_DATA: '/tmp/codex-data',
  });
  assert.equal(vscodeCopilot.host, 'copilot');
  assert.equal(vscodeCopilot.isCopilot, true);
  assert.equal(vscodeCopilot.stateDir, '/tmp/claude-fallback');

  const codex = detectHost({
    PLUGIN_DATA: '/tmp/codex-data',
    QODER_SESSION_ID: 'q-1',
    CODEBUDDY_PLUGIN_ROOT: '/tmp/cb',
    CURSOR_VERSION: '1.0.0',
  });
  assert.equal(codex.host, 'codex');
  assert.equal(codex.isCodex, true);
  assert.equal(codex.isQoder, false);
  assert.equal(codex.stateDir, '/tmp/codex-data');

  const qoder = detectHost({
    QODER_SESSION_ID: 'q-1',
    QODER_CONFIG_DIR: '/tmp/qoder-cfg',
    CODEBUDDY_PLUGIN_ROOT: '/tmp/cb',
    CURSOR_VERSION: '1.0.0',
  });
  assert.equal(qoder.host, 'qoder');
  assert.equal(qoder.isQoder, true);
  assert.equal(qoder.stateDir, '/tmp/qoder-cfg');

  const codebuddy = detectHost({
    CODEBUDDY_PLUGIN_ROOT: '/tmp/cb',
    CODEBUDDY_CONFIG_DIR: '/tmp/cb-cfg',
    CURSOR_VERSION: '1.0.0',
  });
  assert.equal(codebuddy.host, 'codebuddy');
  assert.equal(codebuddy.isCodeBuddy, true);
  assert.equal(codebuddy.stateDir, '/tmp/cb-cfg');

  const cursor = detectHost({
    CURSOR_VERSION: '0.45.0',
  });
  assert.equal(cursor.host, 'cursor');
  assert.equal(cursor.isCursor, true);
  assert.equal(cursor.stateDir, path.join(os.homedir(), '.cursor'));

  const claude = detectHost({
    CLAUDE_CONFIG_DIR: '/tmp/claude-cfg',
  });
  assert.equal(claude.host, 'claude');
  assert.equal(claude.isCopilot, false);
  assert.equal(claude.isCodex, false);
  assert.equal(claude.isQoder, false);
  assert.equal(claude.isCodeBuddy, false);
  assert.equal(claude.isCursor, false);
  assert.equal(claude.stateDir, '/tmp/claude-cfg');

  const copilotCli = detectHost({
    COPILOT_CLI: '1',
    COPILOT_HOME: '/tmp/copilot-home',
    CODEX_MANAGED_BY_NPM: '1',
  });
  assert.equal(copilotCli.host, 'copilot');
  assert.equal(copilotCli.isCopilot, true);
  assert.equal(copilotCli.stateDir, '/tmp/copilot-home');

  const copilotRoot = detectHost({
    COPILOT_PLUGIN_ROOT: '/tmp/copilot-plug',
    CLAUDE_CONFIG_DIR: '/tmp/claude-fallback',
  });
  assert.equal(copilotRoot.host, 'copilot');
  assert.equal(copilotRoot.isCopilot, true);
  assert.equal(copilotRoot.stateDir, '/tmp/claude-fallback');

  const codexNpm = detectHost({
    CODEX_MANAGED_BY_NPM: '1',
    QODER_SESSION_ID: 'q-1',
  });
  assert.equal(codexNpm.host, 'codex');
  assert.equal(codexNpm.isCodex, true);
  assert.equal(codexNpm.stateDir, path.join(os.homedir(), '.codex'));

  const stateOverride = detectHost({
    COPILOT_CLI: '1',
    COPILOT_HOME: '/tmp/copilot-home',
    OPEN_RATTLE_STATE_DIR: '/tmp/sandbox-state',
  });
  assert.equal(stateOverride.host, 'copilot');
  assert.equal(stateOverride.stateDir, '/tmp/sandbox-state');
});

test('formatHookOutput shapes payloads accurately for every host', () => {
  const copilotHost = { isCopilot: true, isCodex: false, isQoder: false, isCodeBuddy: false, isCursor: false };
  assert.deepEqual(
    JSON.parse(formatHookOutput('SessionStart', 'full', 'CTX', copilotHost)),
    { additionalContext: 'CTX' }
  );
  assert.deepEqual(
    JSON.parse(formatHookOutput('UserPromptSubmit', 'full', 'CTX', copilotHost)),
    {}
  );

  for (const flag of ['isCodex', 'isQoder', 'isCodeBuddy']) {
    const host = {
      isCopilot: false,
      isCodex: flag === 'isCodex',
      isQoder: flag === 'isQoder',
      isCodeBuddy: flag === 'isCodeBuddy',
      isCursor: false,
    };
    const parsed = JSON.parse(formatHookOutput('UserPromptSubmit', 'strict', 'HELLO', host));
    assert.equal('systemMessage' in parsed, false);
    assert.deepEqual(parsed, {
      hookSpecificOutput: {
        hookEventName: 'UserPromptSubmit',
        additionalContext: 'HELLO',
      },
    });
  }

  const cursorHost = { isCopilot: false, isCodex: false, isQoder: false, isCodeBuddy: false, isCursor: true };
  assert.equal(formatHookOutput('SessionStart', 'full', '', cursorHost), '');
  assert.deepEqual(
    JSON.parse(formatHookOutput('SessionStart', 'full', 'RULES', cursorHost)),
    { additional_context: 'RULES' }
  );
  assert.deepEqual(
    JSON.parse(formatHookOutput('UserPromptSubmit', 'full', 'RULES', cursorHost)),
    { additional_context: 'RULES', continue: true }
  );

  const claudeHost = { isCopilot: false, isCodex: false, isQoder: false, isCodeBuddy: false, isCursor: false };
  assert.equal(formatHookOutput('SessionStart', 'full', 'RAW TEXT', claudeHost), 'RAW TEXT');
  assert.deepEqual(
    JSON.parse(formatHookOutput('SubagentStart', 'full', 'SUB', claudeHost)),
    {
      hookSpecificOutput: {
        hookEventName: 'SubagentStart',
        additionalContext: 'SUB',
      },
    }
  );
});

test('rattle-activate.js handles fresh session, compact preserve, off, and Cursor rule precedence', () => {
  const dir = makeTempDir();
  try {
    const env = makeBaseEnv(dir);
    const flagPath = path.join(env.CLAUDE_CONFIG_DIR, '.open-rattle-active');

    // Fresh session uses default mode ("full")
    const fresh = runHook(ACTIVATE_SCRIPT, JSON.stringify({ cwd: dir, source: 'startup' }), env, dir);
    assert.equal(fresh.status, 0);
    assert.match(fresh.stdout, /OPEN-RATTLE MODE ACTIVE — level: full/);
    assert.equal(readModeFlag(flagPath), 'full');

    // source: compact preserves live strict mode
    writeModeFlag(flagPath, 'strict');
    const compactStrict = runHook(ACTIVATE_SCRIPT, JSON.stringify({ cwd: dir, source: 'compact' }), env, dir);
    assert.equal(compactStrict.status, 0);
    assert.match(compactStrict.stdout, /OPEN-RATTLE MODE ACTIVE — level: strict/);
    assert.equal(readModeFlag(flagPath), 'strict');

    // source: compact with no flag preserves off and emits nothing
    fs.unlinkSync(flagPath);
    const compactOff = runHook(ACTIVATE_SCRIPT, JSON.stringify({ cwd: dir, source: 'compact' }), env, dir);
    assert.equal(compactOff.status, 0);
    assert.equal(compactOff.stdout, '');
    assert.equal(fs.existsSync(flagPath), false);

    // Explicit off default clears flag and emits nothing
    writeModeFlag(flagPath, 'full');
    const envOff = makeBaseEnv(dir, { OPEN_RATTLE_DEFAULT_MODE: 'off' });
    const offRes = runHook(ACTIVATE_SCRIPT, JSON.stringify({ cwd: dir, source: 'startup' }), envOff, dir);
    assert.equal(offRes.status, 0);
    assert.equal(offRes.stdout, '');
    assert.equal(fs.existsSync(flagPath), false);

    // Cursor rule-file precedence emits notice without overwriting flag
    const cursorProj = path.join(dir, 'cursor-proj');
    const ruleFile = path.join(cursorProj, '.cursor', 'rules', 'open-rattle.mdc');
    fs.mkdirSync(path.dirname(ruleFile), { recursive: true });
    fs.writeFileSync(ruleFile, '---\nalwaysApply: true\n---\nrule\n', 'utf8');

    const cursorEnv = makeBaseEnv(dir, { CURSOR_VERSION: '0.45.0', CURSOR_PROJECT_DIR: cursorProj });
    const cursorRes = runHook(ACTIVATE_SCRIPT, JSON.stringify({ cwd: cursorProj, source: 'startup' }), cursorEnv, cursorProj);
    assert.equal(cursorRes.status, 0);
    const parsed = JSON.parse(cursorRes.stdout);
    assert.match(parsed.additional_context, /takes precedence over dynamic hook injection/);
    assert.ok(parsed.additional_context.includes(ruleFile));
  } finally {
    cleanupTempDir(dir);
  }
});

test('rattle-mode-tracker.js switches modes, handles bare/namespaced/deactivation, Qoder init, and BOM', () => {
  const dir = makeTempDir();
  try {
    const env = makeBaseEnv(dir);
    const flagPath = path.join(env.CLAUDE_CONFIG_DIR, '.open-rattle-active');

    for (const target of ['lite', 'full', 'strict']) {
      const res = runHook(TRACKER_SCRIPT, JSON.stringify({ prompt: `/open-rattle ${target}`, cwd: dir }), env, dir);
      assert.equal(res.status, 0);
      assert.equal(res.stdout, `OPEN-RATTLE MODE ACTIVE — level: ${target}`);
      assert.equal(readModeFlag(flagPath), target);
    }

    // Namespaced command /open-rattle:open-rattle lite
    const nsRes = runHook(
      TRACKER_SCRIPT,
      JSON.stringify({ prompt: '/open-rattle:open-rattle lite', cwd: dir }),
      env,
      dir
    );
    assert.equal(nsRes.status, 0);
    assert.equal(nsRes.stdout, 'OPEN-RATTLE MODE ACTIVE — level: lite');
    assert.equal(readModeFlag(flagPath), 'lite');

    // Bare /open-rattle reports current when active
    const bareOn = runHook(TRACKER_SCRIPT, JSON.stringify({ prompt: '/open-rattle', cwd: dir }), env, dir);
    assert.equal(bareOn.status, 0);
    assert.equal(bareOn.stdout, 'OPEN-RATTLE MODE ACTIVE — level: lite');

    // /open-rattle off clears flag
    const offRes = runHook(TRACKER_SCRIPT, JSON.stringify({ prompt: '/open-rattle off', cwd: dir }), env, dir);
    assert.equal(offRes.status, 0);
    assert.equal(offRes.stdout, 'OPEN-RATTLE MODE OFF');
    assert.equal(fs.existsSync(flagPath), false);

    // Bare /open-rattle turns mode back on when off
    const bareOff = runHook(TRACKER_SCRIPT, JSON.stringify({ prompt: '/open-rattle', cwd: dir }), env, dir);
    assert.equal(bareOff.status, 0);
    assert.equal(bareOff.stdout, 'OPEN-RATTLE MODE ACTIVE — level: full');
    assert.equal(readModeFlag(flagPath), 'full');

    // Does NOT match /open-rattle-spec or /open-rattle-audit
    for (const ignoredCmd of ['/open-rattle-spec auth', '/open-rattle-audit diff']) {
      const ignored = runHook(TRACKER_SCRIPT, JSON.stringify({ prompt: ignoredCmd, cwd: dir }), env, dir);
      assert.equal(ignored.status, 0);
      assert.equal(ignored.stdout, '');
      assert.equal(readModeFlag(flagPath), 'full');
    }

    // Does NOT deactivate on prose containing "normal mode"
    const prose = runHook(
      TRACKER_SCRIPT,
      JSON.stringify({ prompt: 'add a normal mode toggle', cwd: dir }),
      env,
      dir
    );
    assert.equal(prose.status, 0);
    assert.equal(prose.stdout, '');
    assert.equal(readModeFlag(flagPath), 'full');
    assert.equal(isDeactivationCommand('add a normal mode toggle'), false);

    // Standalone deactivation phrases clear flag
    const stopRes = runHook(TRACKER_SCRIPT, JSON.stringify({ prompt: 'stop open-rattle', cwd: dir }), env, dir);
    assert.equal(stopRes.status, 0);
    assert.equal(stopRes.stdout, 'OPEN-RATTLE MODE OFF');
    assert.equal(fs.existsSync(flagPath), false);

    writeModeFlag(flagPath, 'strict');
    const normalRes = runHook(TRACKER_SCRIPT, JSON.stringify({ prompt: 'normal mode.', cwd: dir }), env, dir);
    assert.equal(normalRes.status, 0);
    assert.equal(normalRes.stdout, 'OPEN-RATTLE MODE OFF');
    assert.equal(fs.existsSync(flagPath), false);

    // UTF-8 BOM stripping on stdin JSON
    const bomPayload = `\uFEFF${JSON.stringify({ prompt: '/open-rattle strict', cwd: dir })}`;
    const bomRes = runHook(TRACKER_SCRIPT, bomPayload, env, dir);
    assert.equal(bomRes.status, 0);
    assert.equal(bomRes.stdout, 'OPEN-RATTLE MODE ACTIVE — level: strict');
    assert.equal(readModeFlag(flagPath), 'strict');

    // Qoder first-prompt initialization emits a single valid JSON object
    const qoderEnv = makeBaseEnv(dir, { QODER_SESSION_ID: 'sess-qoder-1' });
    const qoderRes = runHook(
      TRACKER_SCRIPT,
      JSON.stringify({ prompt: 'fix the failing test', cwd: dir }),
      qoderEnv,
      dir
    );
    assert.equal(qoderRes.status, 0);
    const qoderJson = JSON.parse(qoderRes.stdout);
    assert.equal(qoderJson.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
    assert.match(qoderJson.hookSpecificOutput.additionalContext, /OPEN-RATTLE MODE ACTIVE — level: full/);
    const qoderFlag = path.join(qoderEnv.QODER_CONFIG_DIR, '.open-rattle-active');
    assert.equal(readModeFlag(qoderFlag), 'full');
  } finally {
    cleanupTempDir(dir);
  }
});

test('per-project SHA-256 mode isolation when CLAUDE_PROJECT_DIR differs', () => {
  const dir = makeTempDir();
  try {
    const projA = path.join(dir, 'project-a');
    const projB = path.join(dir, 'project-b');
    fs.mkdirSync(projA, { recursive: true });
    fs.mkdirSync(projB, { recursive: true });
    const envA = makeBaseEnv(dir, { CLAUDE_PROJECT_DIR: projA });
    const envB = makeBaseEnv(dir, { CLAUDE_PROJECT_DIR: projB });

    const setA = runHook(TRACKER_SCRIPT, JSON.stringify({ prompt: '/open-rattle strict', cwd: projA }), envA, projA);
    assert.equal(setA.status, 0);
    assert.equal(setA.stdout, 'OPEN-RATTLE MODE ACTIVE — level: strict');

    const setB = runHook(TRACKER_SCRIPT, JSON.stringify({ prompt: '/open-rattle lite', cwd: projB }), envB, projB);
    assert.equal(setB.status, 0);
    assert.equal(setB.stdout, 'OPEN-RATTLE MODE ACTIVE — level: lite');

    const hashA = crypto.createHash('sha256').update(path.normalize(projA)).digest('hex');
    const hashB = crypto.createHash('sha256').update(path.normalize(projB)).digest('hex');
    assert.notEqual(hashA, hashB);

    const fileA = path.join(envA.CLAUDE_CONFIG_DIR, 'open-rattle-modes', hashA);
    const fileB = path.join(envB.CLAUDE_CONFIG_DIR, 'open-rattle-modes', hashB);
    assert.equal(readModeFlag(fileA), 'strict');
    assert.equal(readModeFlag(fileB), 'lite');

    // Re-checking project A still reports strict even though global flag was overwritten by project B
    const checkA = runHook(TRACKER_SCRIPT, JSON.stringify({ prompt: '/open-rattle', cwd: projA }), envA, projA);
    assert.equal(checkA.stdout, 'OPEN-RATTLE MODE ACTIVE — level: strict');
  } finally {
    cleanupTempDir(dir);
  }
});

test('writeDefaultMode writes atomically, preserves sibling keys, rejects invalid JSON, and rejects POSIX hardlinks', () => {
  const dir = makeTempDir();
  try {
    const xdgConfig = path.join(dir, 'xdg-cfg');
    withEnv({ XDG_CONFIG_HOME: xdgConfig }, () => {
      const cfgPath = getConfigPath();
      fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
      fs.writeFileSync(
        cfgPath,
        JSON.stringify({ defaultMode: 'full', quietStartup: true, customSibling: 'keep-me' }, null, 2),
        'utf8'
      );

      assert.equal(writeDefaultMode('strict'), 'strict');
      const updated = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      assert.equal(updated.defaultMode, 'strict');
      assert.equal(updated.quietStartup, true);
      assert.equal(updated.customSibling, 'keep-me');

      // Reject invalid JSON
      fs.writeFileSync(cfgPath, '{ not valid json', 'utf8');
      assert.throws(
        () => writeDefaultMode('lite'),
        (err) => err && err.code === 'OPEN_RATTLE_CONFIG_INVALID'
      );

      // POSIX hardlink rejection
      if (process.platform !== 'win32') {
        fs.writeFileSync(cfgPath, JSON.stringify({ defaultMode: 'full' }), 'utf8');
        const hardlinkPath = path.join(dir, 'hardlink-config.json');
        fs.linkSync(cfgPath, hardlinkPath);
        try {
          assert.throws(
            () => writeDefaultMode('lite'),
            (err) => err && err.code === 'OPEN_RATTLE_CONFIG_HARDLINK'
          );
        } finally {
          fs.unlinkSync(hardlinkPath);
        }
      }
    });
  } finally {
    cleanupTempDir(dir);
  }
});

test('getDefaultMode reads legacy snake_case default_mode and writeDefaultMode writes canonical defaultMode', () => {
  const dir = makeTempDir();
  try {
    const xdgConfig = path.join(dir, 'xdg-cfg');
    withEnv({ XDG_CONFIG_HOME: xdgConfig, OPEN_RATTLE_DEFAULT_MODE: undefined }, () => {
      const cfgPath = getConfigPath();
      fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
      fs.writeFileSync(cfgPath, JSON.stringify({ default_mode: 'strict' }), 'utf8');
      assert.equal(getDefaultMode(), 'strict');

      assert.equal(writeDefaultMode('lite'), 'lite');
      const written = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      assert.equal(written.defaultMode, 'lite');
      assert.equal(getDefaultMode(), 'lite');

      // Canonical defaultMode takes precedence over legacy default_mode when both are present
      fs.writeFileSync(cfgPath, JSON.stringify({ defaultMode: 'full', default_mode: 'strict' }), 'utf8');
      assert.equal(getDefaultMode(), 'full');
    });
  } finally {
    cleanupTempDir(dir);
  }
});

test('rattle-subagent.js injects when active, silences when off, and honors OPEN_RATTLE_SUBAGENT_MATCHER', () => {
  const dir = makeTempDir();
  try {
    const env = makeBaseEnv(dir);
    const flagPath = path.join(env.CLAUDE_CONFIG_DIR, '.open-rattle-active');

    // Silent when flag missing
    const silent = runHook(SUBAGENT_SCRIPT, JSON.stringify({ agent_type: 'coder', cwd: dir }), env, dir);
    assert.equal(silent.status, 0);
    assert.equal(silent.stdout, '');

    // Silent when off
    writeModeFlag(flagPath, 'off');
    const offRes = runHook(SUBAGENT_SCRIPT, JSON.stringify({ agent_type: 'coder', cwd: dir }), env, dir);
    assert.equal(offRes.status, 0);
    assert.equal(offRes.stdout, '');

    // Injects when active
    writeModeFlag(flagPath, 'strict');
    const activeRes = runHook(SUBAGENT_SCRIPT, JSON.stringify({ agent_type: 'coder', cwd: dir }), env, dir);
    assert.equal(activeRes.status, 0);
    const activeJson = JSON.parse(activeRes.stdout);
    assert.equal(activeJson.hookSpecificOutput.hookEventName, 'SubagentStart');
    assert.match(activeJson.hookSpecificOutput.additionalContext, /OPEN-RATTLE MODE ACTIVE — level: strict/);

    // Matcher match
    const matchEnv = makeBaseEnv(dir, { OPEN_RATTLE_SUBAGENT_MATCHER: '^(coder|reviewer)$' });
    const matched = runHook(SUBAGENT_SCRIPT, JSON.stringify({ agent_type: 'reviewer', cwd: dir }), matchEnv, dir);
    assert.equal(matched.status, 0);
    const matchedJson = JSON.parse(matched.stdout);
    assert.match(matchedJson.hookSpecificOutput.additionalContext, /OPEN-RATTLE MODE ACTIVE/);

    // Matcher mismatch
    const missed = runHook(SUBAGENT_SCRIPT, JSON.stringify({ agent_type: 'summarizer', cwd: dir }), matchEnv, dir);
    assert.equal(missed.status, 0);
    assert.equal(missed.stdout, '');

    // Invalid regex fails open
    const badReEnv = makeBaseEnv(dir, { OPEN_RATTLE_SUBAGENT_MATCHER: '[unclosed' });
    const badReRes = runHook(SUBAGENT_SCRIPT, JSON.stringify({ agent_type: 'any', cwd: dir }), badReEnv, dir);
    assert.equal(badReRes.status, 0);
    const badReJson = JSON.parse(badReRes.stdout);
    assert.match(badReJson.hookSpecificOutput.additionalContext, /OPEN-RATTLE MODE ACTIVE/);
  } finally {
    cleanupTempDir(dir);
  }
});

if (process.platform !== 'win32') {
  test('rattle-statusline.sh prints active mode tags and stays empty on off, missing, or bogus values', () => {
    const dir = makeTempDir();
    try {
      const env = makeBaseEnv(dir);
      const flagPath = path.join(env.CLAUDE_CONFIG_DIR, '.open-rattle-active');

      const runStatus = () => {
        const res = spawnSync('sh', [STATUSLINE_SCRIPT], { env, encoding: 'utf8', timeout: 5000 });
        assert.equal(res.status, 0);
        return res.stdout;
      };

      assert.equal(runStatus(), '');

      const expected = {
        lite: '[RATTLE:LITE]',
        full: '[RATTLE:FULL]',
        strict: '[RATTLE:STRICT]',
        off: '',
        bogus: '',
      };
      for (const [mode, tag] of Object.entries(expected)) {
        fs.mkdirSync(path.dirname(flagPath), { recursive: true });
        fs.writeFileSync(flagPath, `${mode}\n`, 'utf8');
        assert.equal(runStatus(), tag, `unexpected statusline output for mode "${mode}"`);
      }
    } finally {
      cleanupTempDir(dir);
    }
  });

  test('rattle-statusline.sh prefers per-project SHA-256 flag over global flag and lets off suppress fallback', () => {
    const dir = makeTempDir();
    try {
      const projDir = path.join(dir, 'proj-alpha');
      fs.mkdirSync(projDir, { recursive: true });
      const env = makeBaseEnv(dir, { CLAUDE_PROJECT_DIR: projDir });
      const globalFlag = path.join(env.CLAUDE_CONFIG_DIR, '.open-rattle-active');
      const projHash = crypto.createHash('sha256').update(projDir).digest('hex');
      const projFlag = path.join(env.CLAUDE_CONFIG_DIR, 'open-rattle-modes', projHash);

      const runStatus = () => {
        const res = spawnSync('sh', [STATUSLINE_SCRIPT], { env, encoding: 'utf8', timeout: 5000 });
        assert.equal(res.status, 0);
        return res.stdout;
      };

      // Global full active, no per-project flag yet -> falls back to global
      fs.mkdirSync(path.dirname(globalFlag), { recursive: true });
      fs.writeFileSync(globalFlag, 'full\n', 'utf8');
      assert.equal(runStatus(), '[RATTLE:FULL]');

      // Per-project strict overrides global full
      fs.mkdirSync(path.dirname(projFlag), { recursive: true });
      fs.writeFileSync(projFlag, 'strict\n', 'utf8');
      assert.equal(runStatus(), '[RATTLE:STRICT]');

      // Per-project off suppresses fallback to global full
      fs.writeFileSync(projFlag, 'off\n', 'utf8');
      assert.equal(runStatus(), '');
    } finally {
      cleanupTempDir(dir);
    }
  });
}

test('filterSkillBodyForMode filters mode rows and quoted examples while preserving prose bullets', () => {
  const sample = [
    '---',
    'name: open-rattle',
    '---',
    '# Heading',
    '',
    '| Mode | Behavior |',
    '| --- | --- |',
    '| **lite** | Lite row |',
    '| **full** | Full row |',
    '| **strict** | Strict row |',
    '| **off** | Off row |',
    '',
    '- lite: "Lite example"',
    '- full: "Full example"',
    '- strict: "Strict example"',
    '- off: "Off example"',
    '- prose note: keep this normal bullet',
    '- **invariant** — keep this pillar bullet',
  ].join('\n');

  const filtered = filterSkillBodyForMode(sample, 'strict');
  assert.equal(filtered.includes('name: open-rattle'), false);
  assert.equal(filtered.includes('| **strict** | Strict row |'), true);
  assert.equal(filtered.includes('| **lite** | Lite row |'), false);
  assert.equal(filtered.includes('| **full** | Full row |'), false);
  assert.equal(filtered.includes('| **off** | Off row |'), false);
  assert.equal(filtered.includes('- strict: "Strict example"'), true);
  assert.equal(filtered.includes('- lite: "Lite example"'), false);
  assert.equal(filtered.includes('- full: "Full example"'), false);
  assert.equal(filtered.includes('- off: "Off example"'), false);
  assert.equal(filtered.includes('- prose note: keep this normal bullet'), true);
  assert.equal(filtered.includes('- **invariant** — keep this pillar bullet'), true);
});

test('getRattleInstructions emits a compact directive under 1500 chars and supports Antigravity protojson', () => {
  const { getRattleInstructions } = require(path.join(HOOKS_DIR, 'rattle-instructions.js'));
  const dir = makeTempDir();
  try {
    const instr = getRattleInstructions('full', dir);
    assert.ok(instr.startsWith('OPEN-RATTLE MODE ACTIVE — level: full'));
    assert.ok(instr.length < 1500, `Expected compact prompt < 1500 chars, got ${instr.length}`);

    const agyOut = formatHookOutput('SessionStart', 'full', instr, { isAntigravity: true });
    const parsed = JSON.parse(agyOut);
    assert.deepEqual(Object.keys(parsed), ['injectSteps']);
    assert.equal(parsed.injectSteps[0].systemMessage.systemMessage, instr);

    const gemOut = formatHookOutput('SessionStart', 'full', instr, { isGemini: true });
    assert.equal(JSON.parse(gemOut).hookSpecificOutput.hookEventName, 'SessionStart');
  } finally {
    cleanupTempDir(dir);
  }
});

test('rattle-ensures.js handles Antigravity camelCase Stop payloads and Gemini AfterAgent output', () => {
  const dir = makeTempDir();
  try {
    fs.mkdirSync(path.join(dir, '.rattle'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, '.rattle', 'contract.json'),
      JSON.stringify({ status: 'open', checks: { ready: false }, ensures: [] }),
      'utf8'
    );
    const env = makeBaseEnv(dir, { OPEN_RATTLE_MODE: 'full' });
    const flag = path.join(env.HOME, '.gemini', 'antigravity-cli', '.open-rattle-active');
    fs.mkdirSync(path.dirname(flag), { recursive: true });
    fs.writeFileSync(flag, 'full\n', 'utf8');

    const payload = JSON.stringify({
      conversationId: 'agy-stop-1',
      cwd: dir,
      terminationReason: 'NO_TOOL_CALL',
      fullyIdle: true,
      lastUserInput: 'finish',
    });

    const agyRes = spawnSync(process.execPath, [path.join(HOOKS_DIR, 'rattle-ensures.js'), '--host', 'antigravity'], {
      input: payload,
      env,
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(agyRes.status, 0);
    assert.equal(JSON.parse(agyRes.stdout).decision, 'continue');

    const gemFlag = path.join(env.HOME, '.gemini', '.open-rattle-active');
    fs.writeFileSync(gemFlag, 'full\n', 'utf8');
    const gemRes = spawnSync(process.execPath, [path.join(HOOKS_DIR, 'rattle-ensures.js'), '--host', 'gemini'], {
      input: JSON.stringify({ session_id: 'gem-1', cwd: dir, termination_reason: 'NO_TOOL_CALL', fully_idle: true }),
      env,
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(gemRes.status, 0);
    assert.equal(JSON.parse(gemRes.stdout).decision, 'deny');
  } finally {
    cleanupTempDir(dir);
  }
});

test('detectHost and rattle-activate.js honor OPEN_RATTLE_STATE_DIR without polluting CLAUDE_CONFIG_DIR', () => {
  const dir = makeTempDir();
  try {
    const isolatedState = path.join(dir, 'isolated-state');
    const env = makeBaseEnv(dir, {
      OPEN_RATTLE_STATE_DIR: isolatedState,
      CLAUDE_PROJECT_DIR: path.join(dir, 'proj'),
    });

    const detected = detectHost(env);
    assert.equal(detected.stateDir, isolatedState);
    assert.equal(detected.statePath, path.join(isolatedState, '.open-rattle-active'));

    const res = runHook(ACTIVATE_SCRIPT, JSON.stringify({ cwd: dir, source: 'startup' }), env, dir);
    assert.equal(res.status, 0);
    assert.equal(readModeFlag(path.join(isolatedState, '.open-rattle-active')), 'full');
    assert.equal(fs.existsSync(path.join(env.CLAUDE_CONFIG_DIR, '.open-rattle-active')), false);
    assert.equal(fs.existsSync(path.join(env.CLAUDE_CONFIG_DIR, 'open-rattle-modes')), false);
  } finally {
    cleanupTempDir(dir);
  }
});

test('detectHost recognizes QODER_PLUGIN_ROOT as qoder', () => {
  const detected = detectHost({
    QODER_PLUGIN_ROOT: '/tmp/qoder-plugin',
    QODER_CONFIG_DIR: '/tmp/qoder-cfg',
    CODEBUDDY_PLUGIN_ROOT: '/tmp/cb',
    CURSOR_VERSION: '1.0.0',
  });
  assert.equal(detected.host, 'qoder');
  assert.equal(detected.isQoder, true);
  assert.equal(detected.stateDir, '/tmp/qoder-cfg');
});

test('rattle-mode-tracker.js emits BeforeAgent and instructions on mode switch for --host gemini', () => {
  const dir = makeTempDir('open-rattle-gemini-tracker-');
  try {
    const env = makeBaseEnv(dir, { GEMINI_CLI_HOME: path.join(dir, 'gemini-home') });
    const res = spawnSync(process.execPath, [TRACKER_SCRIPT, '--host', 'gemini'], {
      input: JSON.stringify({ prompt: '/open-rattle strict', cwd: dir }),
      env,
      cwd: dir,
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(res.status, 0, res.stderr);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.hookSpecificOutput.hookEventName, 'BeforeAgent');
    assert.match(parsed.hookSpecificOutput.additionalContext, /OPEN-RATTLE MODE ACTIVE — level: strict/);
    assert.match(parsed.hookSpecificOutput.additionalContext, /Contract/i);
  } finally {
    cleanupTempDir(dir);
  }
});

test('rattle-subagent.js honors --event PreToolUse and payload.hook_event_name with data.cwd', () => {
  const dir = makeTempDir('open-rattle-qoder-subagent-');
  try {
    const env = makeBaseEnv(dir, { QODER_PLUGIN_ROOT: ROOT });
    const qoderFlag = path.join(env.QODER_CONFIG_DIR, '.open-rattle-active');
    writeModeFlag(qoderFlag, 'full');

    const resFlag = spawnSync(process.execPath, [SUBAGENT_SCRIPT, '--host', 'qoder', '--event', 'PreToolUse'], {
      input: JSON.stringify({ cwd: dir }),
      env,
      cwd: os.tmpdir(),
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(resFlag.status, 0, resFlag.stderr);
    const jsonFlag = JSON.parse(resFlag.stdout);
    assert.equal(jsonFlag.hookSpecificOutput.hookEventName, 'PreToolUse');
    assert.match(jsonFlag.hookSpecificOutput.additionalContext, /OPEN-RATTLE MODE ACTIVE — level: full/);

    const resPayload = spawnSync(process.execPath, [SUBAGENT_SCRIPT, '--host', 'qoder'], {
      input: JSON.stringify({ hook_event_name: 'PreToolUse', cwd: dir }),
      env,
      cwd: os.tmpdir(),
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(resPayload.status, 0, resPayload.stderr);
    const jsonPayload = JSON.parse(resPayload.stdout);
    assert.equal(jsonPayload.hookSpecificOutput.hookEventName, 'PreToolUse');
  } finally {
    cleanupTempDir(dir);
  }
});
