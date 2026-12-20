'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const HOOKS_DIR = path.join(ROOT, 'hooks');
const { writeModeFlag, readModeFlag } = require(path.join(HOOKS_DIR, 'rattle-config.js'));

const HOST_ENV_KEYS = [
  'COPILOT_PLUGIN_DATA',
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
];

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const SKIP_TOKEN = '.' + 'skip';

function makeEnv(tempRoot, overrides = {}) {
  const env = { ...process.env };
  for (const key of HOST_ENV_KEYS) {
    delete env[key];
  }
  env.HOME = tempRoot;
  env.USERPROFILE = tempRoot;
  env.XDG_CONFIG_HOME = path.join(tempRoot, 'xdg-config');
  env.XDG_STATE_HOME = path.join(tempRoot, 'xdg-state');
  env.CLAUDE_CONFIG_DIR = path.join(tempRoot, 'claude-config');
  return { ...env, ...overrides };
}

/**
 * Run a hook script inside a child Node process after replacing process.stdin
 * with a Readable stream that emits raw bytes one byte at a time (including a
 * split 3-byte UTF-8 BOM and multibyte UTF-8 sequences).
 */
function runHookByteByByte(scriptPath, rawBuffer, env, cwd) {
  const driver = [
    "const { Readable } = require('node:stream');",
    'const raw = Buffer.from(process.env.__OR_STDIN_HEX, "hex");',
    'delete process.env.__OR_STDIN_HEX;',
    'let offset = 0;',
    'const stream = new Readable({',
    '  read() {',
    '    if (offset >= raw.length) { this.push(null); return; }',
    '    this.push(raw.subarray(offset, offset + 1));',
    '    offset += 1;',
    '  },',
    '});',
    "Object.defineProperty(process, 'stdin', { value: stream, configurable: true });",
    'const target = process.argv[1];',
    'process.argv = [process.argv[0], target];',
    'require(target);',
  ].join('\n');

  const res = spawnSync(process.execPath, ['-e', driver, scriptPath], {
    cwd: cwd || ROOT,
    env: { ...env, __OR_STDIN_HEX: rawBuffer.toString('hex') },
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(res.error, undefined, `byte-by-byte hook spawn failed: ${res.error}`);
  return res;
}

function withBom(payload) {
  return Buffer.concat([UTF8_BOM, Buffer.from(JSON.stringify(payload), 'utf8')]);
}

function cleanupTempDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
}

test('rattle-activate.js preserves strict mode on compact with 1-byte chunked UTF-8 BOM stdin', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-rattle-utf8-act-'));
  t.after(() => cleanupTempDir(dir));

  const env = makeEnv(dir);
  const flagPath = path.join(env.CLAUDE_CONFIG_DIR, '.open-rattle-active');
  writeModeFlag(flagPath, 'strict');

  const payload = withBom({ cwd: dir, source: 'compact', note: 'révision-🧪 테스트' });
  const res = runHookByteByByte(path.join(HOOKS_DIR, 'rattle-activate.js'), payload, env, dir);
  assert.equal(res.status, 0);
  assert.match(res.stdout, /OPEN-RATTLE MODE ACTIVE — level: strict/);
  assert.equal(readModeFlag(flagPath), 'strict');
});

test('rattle-mode-tracker.js parses /open-rattle strict with 1-byte chunked UTF-8 BOM stdin', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-rattle-utf8-trk-'));
  t.after(() => cleanupTempDir(dir));

  const env = makeEnv(dir);
  const flagPath = path.join(env.CLAUDE_CONFIG_DIR, '.open-rattle-active');

  const payload = withBom({ prompt: '/open-rattle strict', cwd: dir, meta: '한국어-révision-🧪' });
  const res = runHookByteByByte(path.join(HOOKS_DIR, 'rattle-mode-tracker.js'), payload, env, dir);
  assert.equal(res.status, 0);
  assert.equal(res.stdout, 'OPEN-RATTLE MODE ACTIVE — level: strict');
  assert.equal(readModeFlag(flagPath), 'strict');
});

test('rattle-subagent.js matches multibyte agent_type under 1-byte chunked UTF-8 BOM stdin', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-rattle-utf8-sub-'));
  t.after(() => cleanupTempDir(dir));

  const env = makeEnv(dir, { OPEN_RATTLE_SUBAGENT_MATCHER: '^révision-🧪$' });
  const flagPath = path.join(env.CLAUDE_CONFIG_DIR, '.open-rattle-active');
  writeModeFlag(flagPath, 'strict');

  const matchedPayload = withBom({ agent_type: 'révision-🧪', cwd: dir, note: '테스트' });
  const matched = runHookByteByByte(path.join(HOOKS_DIR, 'rattle-subagent.js'), matchedPayload, env, dir);
  assert.equal(matched.status, 0);
  const matchedJson = JSON.parse(matched.stdout);
  assert.equal(matchedJson.hookSpecificOutput.hookEventName, 'SubagentStart');
  assert.match(matchedJson.hookSpecificOutput.additionalContext, /OPEN-RATTLE MODE ACTIVE — level: strict/);

  const missedPayload = withBom({ agent_type: 'autre-테스트', cwd: dir });
  const missed = runHookByteByByte(path.join(HOOKS_DIR, 'rattle-subagent.js'), missedPayload, env, dir);
  assert.equal(missed.status, 0);
  assert.equal(missed.stdout, '');
});

test('rattle-contract-guard.js denies multibyte file path and content under 1-byte chunked UTF-8 BOM stdin', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-rattle-utf8-grd-'));
  t.after(() => cleanupTempDir(dir));

  const env = makeEnv(dir, { OPEN_RATTLE_MODE: 'strict' });
  const targetFile = path.join(dir, 'révision-테스트.test.js');
  const payload = withBom({
    cwd: dir,
    tool_name: 'Write',
    tool_input: {
      file_path: targetFile,
      content: `// 🧪 한국어 주석\ntest${SKIP_TOKEN}('révision-테스트', () => {});\n`,
    },
  });

  const res = runHookByteByByte(path.join(HOOKS_DIR, 'rattle-contract-guard.js'), payload, env, dir);
  assert.equal(res.status, 0);
  const parsed = JSON.parse(res.stdout);
  assert.equal(parsed.hookSpecificOutput.permissionDecision, 'deny');
  assert.match(parsed.hookSpecificOutput.permissionDecisionReason, /révision-테스트\.test\.js/);
});

test('rattle-ensures.js handles empty/malformed and open contract multibyte last_user_input byte-by-byte', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-rattle-utf8-ens-'));
  t.after(() => cleanupTempDir(dir));

  const env = makeEnv(dir, {
    OPEN_RATTLE_MODE: 'strict',
    OPEN_RATTLE_STATE_DIR: path.join(dir, 'state'),
  });

  const emptyRes = runHookByteByByte(
    path.join(HOOKS_DIR, 'rattle-ensures.js'),
    UTF8_BOM,
    env,
    dir
  );
  assert.equal(emptyRes.status, 0);
  assert.equal(emptyRes.stdout, '{}');

  const malformedRes = runHookByteByByte(
    path.join(HOOKS_DIR, 'rattle-ensures.js'),
    Buffer.concat([UTF8_BOM, Buffer.from('{broken-테스트-🧪', 'utf8')]),
    env,
    dir
  );
  assert.equal(malformedRes.status, 0);
  assert.equal(malformedRes.stdout, '{}');

  const contractDir = path.join(dir, '.rattle');
  fs.mkdirSync(contractDir, { recursive: true });
  fs.writeFileSync(
    path.join(contractDir, 'contract.json'),
    JSON.stringify({ status: 'open', checks: { '테스트_검증': false }, ensures: [] }),
    'utf8'
  );

  const openPayload = withBom({
    cwd: dir,
    session_id: 'utf8-session',
    termination_reason: 'NO_TOOL_CALL',
    fully_idle: true,
    last_assistant_message: 'révision-🧪 완료 시도',
    last_user_input: '한국어 테스트 검증 마무리',
  });
  const openRes = runHookByteByByte(path.join(HOOKS_DIR, 'rattle-ensures.js'), openPayload, env, dir);
  assert.equal(openRes.status, 0);
  const parsed = JSON.parse(openRes.stdout);
  assert.equal(parsed.decision, 'block');
  assert.match(parsed.reason, /테스트_검증/);
});
