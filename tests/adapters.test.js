'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'open-rattle.js');
const OPENCODE_PLUGIN_PATH = path.join(ROOT, '.opencode', 'plugins', 'open-rattle.mjs');
const cursorHooks = require(path.join(ROOT, 'scripts', 'cursor-hooks.js'));
const { parseCommandFile, parseSkillFile, parseFrontmatter } = require(
  path.join(ROOT, '.opencode', 'plugins', 'open-rattle-frontmatter.cjs')
);

function makeTempDir(prefix = 'open-rattle-adapters-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanupTempDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function runNode(args, opts = {}) {
  const res = spawnSync(process.execPath, args, {
    cwd: opts.cwd || ROOT,
    env: opts.env || process.env,
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(res.error, undefined, `node ${args.join(' ')} failed: ${res.error}`);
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
  const restore = () => {
    for (const key of Object.keys(saved)) {
      if (saved[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = saved[key];
      }
    }
  };
  try {
    const out = fn();
    if (out && typeof out.then === 'function') {
      return out.finally(restore);
    }
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

test('checker scripts pass: check-rule-copies, check-versions, check-manifests', () => {
  for (const script of ['check-rule-copies.js', 'check-versions.js', 'check-manifests.js']) {
    const res = runNode([path.join(ROOT, 'scripts', script)]);
    assert.equal(res.status, 0, `${script} failed:\n${res.stdout}\n${res.stderr}`);
  }
});

test('sync-adapters.js is idempotent and leaves checks green', () => {
  const syncRes = runNode([path.join(ROOT, 'scripts', 'sync-adapters.js')]);
  assert.equal(syncRes.status, 0, syncRes.stderr);

  for (const script of ['check-manifests.js', 'check-rule-copies.js']) {
    const res = runNode([path.join(ROOT, 'scripts', script)]);
    assert.equal(res.status, 0, `${script} failed after sync:\n${res.stderr}`);
  }
});

test('bump-version.js supports --dry-run and rejects invalid semver', () => {
  const ok = runNode([path.join(ROOT, 'scripts', 'bump-version.js'), '0.2.0', '--dry-run']);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /\[dry-run\] Planned version bump to 0\.2\.0/);
  assert.match(ok.stdout, /No files modified/);

  const bad = runNode([path.join(ROOT, 'scripts', 'bump-version.js'), '0.2.x']);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /Usage:/);
});

test('frontmatter helper parses block scalars, CRLF, commands, and skills', () => {
  const parsed = parseFrontmatter('---\r\nname: demo\r\ndescription: >-\r\n  line one\r\n  line two\r\n---\r\nBody\r\n');
  assert.equal(parsed.frontmatter.name, 'demo');
  assert.equal(parsed.frontmatter.description, 'line one line two');
  assert.equal(parsed.body, 'Body');

  const skill = parseSkillFile(path.join(ROOT, 'skills', 'open-rattle', 'SKILL.md'));
  assert.equal(skill.name, 'open-rattle');
  assert.ok(skill.body.includes('OPEN-RATTLE') || skill.body.includes('Contract-First'));

  const cmd = parseCommandFile(path.join(ROOT, '.opencode', 'command', 'open-rattle.md'));
  assert.equal(cmd.name, 'open-rattle');
  assert.ok(cmd.description.length > 0);
});

test('OpenCode plugin exports only default and works for V2 setup(ctx) and V1 server()', async () => {
  const dir = makeTempDir();
  try {
    const mod = await import(pathToFileURL(OPENCODE_PLUGIN_PATH).href);
    assert.deepEqual(Object.keys(mod), ['default']);
    const plugin = mod.default;
    assert.equal(plugin.id, 'open-rattle');

    await withEnv(
      {
        XDG_CONFIG_HOME: path.join(dir, 'xdg-cfg'),
        OPEN_RATTLE_DEFAULT_MODE: 'strict',
        OPEN_RATTLE_QUIET_STARTUP: undefined,
        OPEN_RATTLE_HIDE_STATUS: undefined,
        OPEN_RATTLE_BYPASS: undefined,
        OPEN_RATTLE_GUARD: undefined,
      },
      async () => {
        // V2 setup(ctx)
        const registeredSkills = [];
        const registeredCommands = [];
        const sessionHooks = {};
        const toolHooks = {};
        const logs = [];
        const ctx = {
          skills: { register: async (s) => registeredSkills.push(s) },
          commands: { register: async (c) => registeredCommands.push(c) },
          session: { hook: async (name, fn) => { sessionHooks[name] = fn; } },
          tool: { hook: async (name, fn) => { toolHooks[name] = fn; } },
          log: (msg) => logs.push(msg),
        };
        await plugin.setup(ctx);
        assert.equal(registeredSkills.length, 6);
        assert.equal(registeredCommands.length, 6);
        assert.equal(typeof sessionHooks.context, 'function');
        assert.equal(typeof sessionHooks.compaction, 'function');
        assert.equal(typeof toolHooks['tool.execute.before'], 'function');
        assert.ok(logs.some((m) => m.includes('open-rattle active')));

        // Trailing part + no false positive on AGENTS.md mention
        const out = { system: [{ type: 'text', text: 'AGENTS.md: use open-rattle rules.' }] };
        await sessionHooks.context({ cwd: dir }, out);
        assert.equal(out.system.length, 2);
        assert.equal(out.system[0].text, 'AGENTS.md: use open-rattle rules.');
        assert.match(out.system[1].text, /OPEN-RATTLE MODE ACTIVE — level: strict/);

        // Dedup against OPEN-RATTLE MODE ACTIVE marker
        await sessionHooks.compaction({ cwd: dir }, out);
        assert.equal(out.system.length, 2);

        // Strict deny in V2 tool hook
        const skipToken = '.' + 'skip';
        await assert.rejects(
          () =>
            toolHooks['tool.execute.before'](
              { tool: 'Write', cwd: dir },
              { args: { file_path: path.join(dir, 'a.test.js'), content: `test${skipToken}('x', () => {});\n` } }
            ),
          /open-rattle \(strict\)/
        );

        // V1 server()
        const v1Logs = [];
        const hooks = await plugin.server({
          client: { app: { log: async (entry) => v1Logs.push(entry) } },
        });
        const cfg = {};
        await hooks.config(cfg);
        assert.equal(Object.keys(cfg.command).length, 6);
        assert.ok(cfg.skills.paths.includes(path.join(ROOT, 'skills')));

        // V1 system transform appends trailing element without mutating prefix
        const prefix = 'BASE SYSTEM PROMPT';
        const sysOut = { system: [prefix] };
        await hooks['experimental.chat.system.transform']({ cwd: dir }, sysOut);
        assert.equal(sysOut.system.length, 2);
        assert.equal(sysOut.system[0], prefix);
        assert.match(sysOut.system[1], /OPEN-RATTLE MODE ACTIVE — level: strict/);

        // V1 strict deny throws Error
        await assert.rejects(
          () =>
            hooks['tool.execute.before'](
              { tool: 'Write' },
              { args: { file_path: path.join(dir, 'b.test.js'), content: `test${skipToken}('y', () => {});\n` } }
            ),
          /open-rattle \(strict\)/
        );

        // V1 command.execute.before switches mode and writes flag
        await hooks['command.execute.before']({ command: '/open-rattle', arguments: 'lite' });
        assert.ok(v1Logs.some((e) => e.body.message.includes('lite')));
        const flagFile = path.join(dir, 'xdg-cfg', 'opencode', '.open-rattle-active');
        assert.equal(fs.readFileSync(flagFile, 'utf8').trim(), 'lite');
      }
    );
  } finally {
    cleanupTempDir(dir);
  }
});

test('cursor-hooks.js installs idempotently, preserves siblings, uninstalls cleanly, and rejects malformed JSON', () => {
  const dir = makeTempDir();
  try {
    const hooksFile = path.join(dir, '.cursor', 'hooks.json');
    fs.mkdirSync(path.dirname(hooksFile), { recursive: true });
    fs.writeFileSync(
      hooksFile,
      JSON.stringify(
        {
          version: 1,
          customKey: 'keep-me',
          hooks: {
            sessionStart: [{ command: 'echo sibling-hook' }],
            customEvent: [{ command: 'echo other' }],
          },
        },
        null,
        2
      ),
      'utf8'
    );

    const first = cursorHooks.install('project', dir);
    assert.equal(first.path, hooksFile);
    const countAfterFirst = first.hooks.sessionStart.length;
    assert.ok(countAfterFirst >= 2);
    assert.equal(first.hooks.sessionStart[0].command, 'echo sibling-hook');

    // Idempotent re-install
    const second = cursorHooks.install('project', dir);
    assert.equal(second.hooks.sessionStart.length, countAfterFirst);
    const rawAfterSecond = JSON.parse(fs.readFileSync(hooksFile, 'utf8'));
    assert.equal(rawAfterSecond.customKey, 'keep-me');
    assert.deepEqual(rawAfterSecond.hooks.customEvent, [{ command: 'echo other' }]);

    // Uninstall removes only open-rattle entries
    const uninstalled = cursorHooks.uninstall('project', dir);
    assert.equal(uninstalled.changed, true);
    assert.equal(uninstalled.removed, false);
    const afterUninstall = JSON.parse(fs.readFileSync(hooksFile, 'utf8'));
    assert.equal(afterUninstall.customKey, 'keep-me');
    assert.deepEqual(afterUninstall.hooks.sessionStart, [{ command: 'echo sibling-hook' }]);
    assert.deepEqual(afterUninstall.hooks.customEvent, [{ command: 'echo other' }]);

    // Refuses malformed JSON
    fs.writeFileSync(hooksFile, '{ invalid json', 'utf8');
    assert.throws(() => cursorHooks.install('project', dir), SyntaxError);
    assert.throws(() => cursorHooks.uninstall('project', dir), SyntaxError);
  } finally {
    cleanupTempDir(dir);
  }
});

test('bin/open-rattle.js supports --version, init, check --json, mode, and doctor --json', () => {
  const dir = makeTempDir();
  try {
    const env = {
      ...process.env,
      XDG_CONFIG_HOME: path.join(dir, 'xdg-cfg'),
      OPEN_RATTLE_STATE_DIR: path.join(dir, 'state'),
    };
    delete env.OPEN_RATTLE_BYPASS;
    delete env.OPEN_RATTLE_GUARD;
    delete env.OPEN_RATTLE_ENSURES;

    const ver = runNode([BIN, '--version'], { cwd: dir, env });
    assert.equal(ver.status, 0);
    assert.equal(ver.stdout.trim(), '0.2.0');

    // Fake Node project for init detection
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'demo', scripts: { test: 'node -e "process.exit(0)"' } }),
      'utf8'
    );

    const init = runNode([BIN, 'init', '--mode', 'full'], { cwd: dir, env });
    assert.equal(init.status, 0, init.stderr);
    const tomlText = fs.readFileSync(path.join(dir, 'rattle.toml'), 'utf8');
    assert.match(tomlText, /mode = "full"/);
    assert.match(tomlText, /name = "npm-test"/);

    // Replace ensures with deterministic cross-platform node check + valid done contract
    fs.writeFileSync(
      path.join(dir, 'rattle.toml'),
      [
        'mode = "full"',
        '[circuit_breaker]',
        'max_consecutive_blocks = 3',
        'total_ensures_budget_secs = 20',
        '[[ensures]]',
        'name = "smoke"',
        'cmd = "node -e \\"process.exit(0)\\""',
        'expect_exit = 0',
        'timeout_secs = 5',
      ].join('\n'),
      'utf8'
    );
    fs.mkdirSync(path.join(dir, '.rattle'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, '.rattle', 'contract.json'),
      JSON.stringify({ status: 'done', checks: { smoke: true }, ensures: [] }),
      'utf8'
    );

    const check = runNode([BIN, 'check', '--json'], { cwd: dir, env });
    assert.equal(check.status, 0, check.stdout);
    const checkJson = JSON.parse(check.stdout);
    assert.equal(checkJson.ok, true);
    assert.equal(checkJson.passed, 1);
    assert.equal(checkJson.failed, 0);

    // mode reads & updates rattle.toml
    const readModeBefore = runNode([BIN, 'mode'], { cwd: dir, env });
    assert.equal(readModeBefore.status, 0);
    assert.match(readModeBefore.stdout, /^full\b/);

    const setMode = runNode([BIN, 'mode', 'strict'], { cwd: dir, env });
    assert.equal(setMode.status, 0);
    assert.match(fs.readFileSync(path.join(dir, 'rattle.toml'), 'utf8'), /mode = "strict"/);

    const readModeAfter = runNode([BIN, 'mode'], { cwd: dir, env });
    assert.equal(readModeAfter.status, 0);
    assert.match(readModeAfter.stdout, /^strict\b/);

    // doctor --json reports version 0.2.0
    const doctor = runNode([BIN, 'doctor', '--json'], { cwd: dir, env });
    assert.equal(doctor.status, 0);
    const doctorJson = JSON.parse(doctor.stdout);
    assert.equal(doctorJson.version, '0.2.0');
    assert.equal(doctorJson.mode, 'strict');
    assert.equal(doctorJson.guard_enabled, true);
    assert.equal(doctorJson.ensures_enabled, true);
  } finally {
    cleanupTempDir(dir);
  }
});
