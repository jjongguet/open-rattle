'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const HOOKS_DIR = path.join(ROOT, 'hooks');

const POSIX_ONLY_RE = /\bcommand\s+-v\b|&&|\|\||>\/dev\/null|2>&1|\bexec\s+/;

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relPath), 'utf8'));
}

function collectHookCommands(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) collectHookCommands(item, out);
    return out;
  }
  if (typeof node.command === 'string') {
    out.push(node.command);
  }
  for (const val of Object.values(node)) {
    collectHookCommands(val, out);
  }
  return out;
}

function cleanupTempDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
}

test('hooks/claude-codex-hooks.json uses a single cross-platform launcher with no POSIX-only syntax or placeholders', () => {
  const raw = fs.readFileSync(path.join(HOOKS_DIR, 'claude-codex-hooks.json'), 'utf8');
  assert.equal(raw.includes('commandWindows'), false);
  assert.equal(raw.includes('${CLAUDE_PLUGIN_ROOT}'), false);
  assert.equal(raw.includes('${PLUGIN_ROOT}'), false);

  const parsed = JSON.parse(raw);
  const commands = collectHookCommands(parsed.hooks);
  assert.ok(commands.length >= 5, 'expected at least 5 hook commands');

  for (const cmd of commands) {
    assert.equal(POSIX_ONLY_RE.test(cmd), false, `POSIX-only syntax found in command: ${cmd}`);
    const match = cmd.match(/\bhooks\/([A-Za-z0-9._-]+\.js)\b/);
    assert.ok(match, `expected hooks/<script>.js argument in command: ${cmd}`);
    const scriptPath = path.join(HOOKS_DIR, match[1]);
    assert.equal(fs.existsSync(scriptPath), true, `missing referenced hook script: ${scriptPath}`);
  }

  const preToolEntries = parsed.hooks.PreToolUse || [];
  assert.ok(preToolEntries.length >= 1, 'expected PreToolUse hook entry');
  const matcherParts = new Set(String(preToolEntries[0].matcher || '').split('|'));
  for (const requiredTool of [
    'Write',
    'Edit',
    'MultiEdit',
    'NotebookEdit',
    'write_file',
    'write_to_file',
    'edit_file',
    'replace_file_content',
    'multi_replace_file_content',
    'create_file',
    'create',
    'patch_file',
    'apply_patch',
    'patch',
    'strreplace',
    'search_replace',
    'replace',
    'Bash',
    'shell',
    'run_command',
    'terminal',
    'exec_command',
  ]) {
    assert.equal(matcherParts.has(requiredTool), true, `PreToolUse matcher missing ${requiredTool}`);
  }

  const agyHooks = readJson('hooks.json');
  const agyMatcherParts = new Set(String(agyHooks['open-rattle'].PreToolUse[0].matcher || '').split('|'));
  for (const requiredTool of [
    'create_file',
    'create',
    'patch',
    'strreplace',
    'search_replace',
    'replace',
    'run_command',
    'Bash',
    'shell',
    'terminal',
    'exec_command',
  ]) {
    assert.equal(agyMatcherParts.has(requiredTool), true, `Antigravity PreToolUse matcher missing ${requiredTool}`);
  }
});

test('claude-codex-hooks.json shared launcher executes cleanly for CLAUDE_PLUGIN_ROOT, PLUGIN_ROOT, and empty env', () => {
  const parsed = readJson('hooks/claude-codex-hooks.json');
  const launcherCmd = parsed.hooks.SessionStart[0].hooks[0].command;

  const baseEnv = { ...process.env };
  delete baseEnv.CLAUDE_PLUGIN_ROOT;
  delete baseEnv.PLUGIN_ROOT;
  delete baseEnv.PLUGIN_DATA;
  delete baseEnv.COPILOT_PLUGIN_DATA;
  delete baseEnv.COPILOT_CLI;
  delete baseEnv.COPILOT_HOOK_DIR;
  delete baseEnv.COPILOT_PLUGIN_ROOT;
  delete baseEnv.COPILOT_HOME;
  delete baseEnv.CODEX_MANAGED_BY_NPM;
  delete baseEnv.CODEX_MANAGED_PACKAGE_ROOT;
  delete baseEnv.OPEN_RATTLE_STATE_DIR;
  delete baseEnv.QODER_SESSION_ID;
  delete baseEnv.CODEBUDDY_PLUGIN_ROOT;
  delete baseEnv.CURSOR_VERSION;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-rattle-win-launch-'));
  try {
    const claudeCfg = path.join(dir, 'claude-cfg');
    const codexData = path.join(dir, 'codex-data');
    fs.mkdirSync(claudeCfg, { recursive: true });
    fs.mkdirSync(codexData, { recursive: true });

    const cases = [
      {
        label: 'CLAUDE_PLUGIN_ROOT',
        env: { ...baseEnv, CLAUDE_PLUGIN_ROOT: ROOT, CLAUDE_CONFIG_DIR: claudeCfg, OPEN_RATTLE_DEFAULT_MODE: 'full' },
        expectActive: true,
      },
      {
        label: 'PLUGIN_ROOT',
        env: { ...baseEnv, PLUGIN_ROOT: ROOT, PLUGIN_DATA: codexData, OPEN_RATTLE_DEFAULT_MODE: 'full' },
        expectActive: true,
      },
      {
        label: 'CODEX_MANAGED_PACKAGE_ROOT',
        env: { ...baseEnv, CODEX_MANAGED_PACKAGE_ROOT: ROOT, PLUGIN_DATA: codexData, OPEN_RATTLE_DEFAULT_MODE: 'full' },
        expectActive: true,
      },
      {
        label: 'empty env',
        env: { ...baseEnv, OPEN_RATTLE_DEFAULT_MODE: 'full' },
        expectActive: false,
      },
    ];

    for (const c of cases) {
      const res = spawnSync(launcherCmd, {
        shell: true,
        env: c.env,
        cwd: dir,
        input: JSON.stringify({ cwd: dir, source: 'startup' }),
        encoding: 'utf8',
        timeout: 10000,
      });
      assert.equal(res.error, undefined, `launcher failed for ${c.label}: ${res.error}`);
      assert.equal(res.status, 0, `non-zero exit for ${c.label}: ${res.stderr}`);
      assert.equal(res.stderr, '', `unexpected stderr for ${c.label}: ${res.stderr}`);
      if (c.expectActive) {
        assert.match(res.stdout, /OPEN-RATTLE MODE ACTIVE — level: full/, `expected activation for ${c.label}`);
      } else {
        assert.equal(res.stdout, '', 'expected silent no-op when no plugin root env is set');
      }
    }
  } finally {
    cleanupTempDir(dir);
  }
});

test('copilot, qoder, and cursor hook manifests avoid raw shell interpolation placeholders', () => {
  const copilotRaw = fs.readFileSync(path.join(HOOKS_DIR, 'copilot-hooks.json'), 'utf8');
  assert.equal(copilotRaw.includes('$PLUGIN_ROOT/'), false);
  assert.equal(copilotRaw.includes('${PLUGIN_ROOT}'), false);

  const qoderRaw = fs.readFileSync(path.join(HOOKS_DIR, 'qoder-hooks.json'), 'utf8');
  assert.equal(qoderRaw.includes('${QODER_PLUGIN_ROOT}'), false);
  const qoderParsed = JSON.parse(qoderRaw);
  assert.match(qoderParsed.hooks.UserPromptSubmit[0].hooks[0].command, /--host qoder\b/);
  assert.match(qoderParsed.hooks.PreToolUse[0].hooks[0].command, /--host qoder --event PreToolUse\b/);

  const copilotParsed = JSON.parse(copilotRaw);
  assert.match(copilotParsed.hooks.sessionStart[0].bash, /COPILOT_PLUGIN_ROOT/);
  assert.match(copilotParsed.hooks.sessionStart[0].powershell, /COPILOT_PLUGIN_ROOT/);

  const cursorRaw = fs.readFileSync(path.join(HOOKS_DIR, 'cursor-hooks.json'), 'utf8');
  assert.equal(cursorRaw.includes('OPEN_RATTLE_DIR'), false);
  const cursorParsed = JSON.parse(cursorRaw);
  const cursorCommands = collectHookCommands(cursorParsed.hooks);
  assert.ok(cursorCommands.length >= 3);
  for (const cmd of cursorCommands) {
    const match = cmd.match(/\.\/hooks\/([A-Za-z0-9._-]+\.js)\b/);
    assert.ok(match, `expected ./hooks/<script>.js in cursor command: ${cmd}`);
    const scriptPath = path.join(HOOKS_DIR, match[1]);
    assert.equal(fs.existsSync(scriptPath), true, `missing cursor hook script: ${scriptPath}`);
  }
});
