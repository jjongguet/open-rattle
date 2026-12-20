'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { execFileSync, spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'cli', 'open-rattle.js');
const OPENCODE_PLUGIN_PATH = path.join(ROOT, '.opencode', 'plugins', 'open-rattle.mjs');
const cursorHooks = require(path.join(ROOT, 'scripts', 'cursor-hooks.js'));
const { JSON_MANIFESTS, checkManifests } = require(path.join(ROOT, 'scripts', 'check-manifests.js'));
const { checkDocLinks, slugifyHeading } = require(path.join(ROOT, 'scripts', 'check-doc-links.js'));
const { AGENT_SPECS, probeAgents } = require(path.join(ROOT, 'scripts', 'probe-agents.js'));
const { RULE_TARGETS, installAgent } = require(path.join(ROOT, 'scripts', 'install-agent.js'));
const { parseCommandFile, parseSkillFile, parseFrontmatter } = require(
  path.join(ROOT, '.opencode', 'plugins', 'open-rattle-frontmatter.cjs')
);

function makeTempDir(prefix = 'open-rattle-adapters-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanupTempDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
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

test('checker scripts pass: check-rule-copies, check-versions, check-manifests (26 manifests), check-doc-links', () => {
  assert.equal(JSON_MANIFESTS.length, 26);
  assert.deepEqual(checkManifests(), []);
  for (const script of ['check-rule-copies.js', 'check-versions.js', 'check-manifests.js', 'check-doc-links.js']) {
    const res = runNode([path.join(ROOT, 'scripts', script)]);
    assert.equal(res.status, 0, `${script} failed:\n${res.stdout}\n${res.stderr}`);
  }
});

test('check-doc-links.js validates repo markdown links and slugifyHeading handles ASCII, &, Hangul, and duplicates', () => {
  const report = checkDocLinks(ROOT);
  assert.deepEqual(report.errors, []);
  assert.ok(report.fileCount > 0);
  assert.ok(report.linkCount > 0);

  assert.equal(slugifyHeading('Quick Start Guide'), 'quick-start-guide');
  assert.equal(slugifyHeading('Plugin & Hook Hosts'), 'plugin--hook-hosts');
  assert.equal(slugifyHeading('계약 우선 개발 가이드'), '계약-우선-개발-가이드');

  const dir = makeTempDir();
  try {
    fs.writeFileSync(
      path.join(dir, 'README.md'),
      ['# Notes', '', 'See [first](#notes) and [second](#notes-1).', '', '# Notes', ''].join('\n'),
      'utf8'
    );
    const dupOk = checkDocLinks(dir);
    assert.deepEqual(dupOk.errors, []);

    fs.writeFileSync(
      path.join(dir, 'README.md'),
      ['# Notes', '', 'See [broken](#notes-2).', ''].join('\n'),
      'utf8'
    );
    const dupFail = checkDocLinks(dir);
    assert.equal(dupFail.errors.length, 1);
    assert.match(dupFail.errors[0], /missing heading anchor/);
  } finally {
    cleanupTempDir(dir);
  }
});

test('probe-agents.js returns all 16 agents with exact shape using injected filesystem/env mocks', () => {
  assert.equal(AGENT_SPECS.length, 16);
  const homeDir = path.join(os.tmpdir(), 'fake-home');
  const binDir = path.join(os.tmpdir(), 'fake-bin');
  const existing = new Set([
    path.join(homeDir, '.claude'),
    path.join(binDir, 'cursor'),
  ]);
  const agents = probeAgents({
    env: { QODER_CONFIG_DIR: path.join(homeDir, '.qoder-custom') },
    homeDir,
    pathDirs: [binDir],
    platform: 'linux',
    existsFn: (p) => existing.has(p),
  });

  assert.equal(agents.length, 16);
  const requiredKeys = ['id', 'name', 'installed', 'evidence', 'install_cmd', 'native_install_supported'].sort();
  for (const agent of agents) {
    assert.deepEqual(Object.keys(agent).sort(), requiredKeys);
    assert.equal(typeof agent.installed, 'boolean');
    assert.equal(Array.isArray(agent.evidence), true);
    assert.equal(typeof agent.install_cmd, 'string');
    assert.ok(agent.install_cmd.length > 0);
    assert.equal(typeof agent.native_install_supported, 'boolean');
  }

  const byId = new Map(agents.map((a) => [a.id, a]));
  assert.equal(byId.get('claude').installed, true);
  assert.equal(byId.get('cursor').installed, true);
  assert.equal(byId.get('qoder').installed, true);
  assert.ok(byId.get('qoder').evidence.includes('env:QODER_CONFIG_DIR'));
  assert.equal(byId.get('goose').installed, false);
  assert.equal(byId.get('opencode').native_install_supported, true);
  assert.equal(byId.get('opencode').install_cmd, 'open-rattle install opencode');
  assert.equal(byId.get('gemini').native_install_supported, true);
  assert.equal(byId.get('gemini').install_cmd, 'open-rattle install gemini');
});

test('installAgent(opencode) manages shim lifecycle and generates importable ESM plugin', async () => {
  const dir = makeTempDir('open-rattle-opencode-shim-');
  try {
    const expectedTarget = path.join(dir, '.opencode', 'plugins', 'open-rattle.js');
    const legacyTarget = path.join(dir, '.opencode', 'plugins', 'open-rattle.mjs');
    fs.mkdirSync(path.dirname(legacyTarget), { recursive: true });
    fs.writeFileSync(legacyTarget, '// Installed by open-rattle\nexport default {};\n', 'utf8');

    const dry = installAgent('opencode', { cwd: dir, project: true, dryRun: true });
    assert.equal(dry.status, 'dry-run');
    assert.equal(dry.would_overwrite, false);
    assert.equal(dry.target, expectedTarget);
    assert.equal(fs.existsSync(expectedTarget), false);
    assert.equal(fs.existsSync(legacyTarget), true);

    const installed = installAgent('opencode', { cwd: dir, project: true });
    assert.equal(installed.status, 'installed');
    assert.equal(installed.target, expectedTarget);
    assert.equal(fs.existsSync(expectedTarget), true);
    assert.equal(fs.existsSync(legacyTarget), false, 'legacy marked .mjs shim should be cleaned up');
    const firstContent = fs.readFileSync(expectedTarget, 'utf8');
    assert.ok(firstContent.includes('// Installed by open-rattle'));

    fs.writeFileSync(expectedTarget, '// custom shim\n', 'utf8');
    const skipped = installAgent('opencode', { cwd: dir, project: true });
    assert.equal(skipped.status, 'skipped');
    assert.equal(fs.readFileSync(expectedTarget, 'utf8'), '// custom shim\n');

    const forced = installAgent('opencode', { cwd: dir, project: true, force: true });
    assert.equal(forced.status, 'installed');
    assert.equal(forced.overwritten, true);
    assert.ok(fs.readFileSync(expectedTarget, 'utf8').includes('// Installed by open-rattle'));

    const mod = await import(pathToFileURL(forced.target).href);
    assert.equal(mod.default.id, 'open-rattle');
    assert.equal(typeof mod.default.setup, 'function');
    assert.equal(typeof mod.default.server, 'function');
  } finally {
    cleanupTempDir(dir);
  }
});

test('check-doc-links.js flags broken HTML img/source/anchor refs while ignoring fenced code blocks', () => {
  const dir = makeTempDir('open-rattle-doc-html-');
  try {
    fs.writeFileSync(
      path.join(dir, 'README.md'),
      [
        '# Heading',
        '',
        '<img src="./missing.png">',
        '<source srcset="./also-missing.svg 2x">',
        '<a href="#missing-heading">x</a>',
        '',
        '```html',
        '<img src="./ignored.png">',
        '```',
        '',
      ].join('\n'),
      'utf8'
    );
    const report = checkDocLinks(dir);
    assert.equal(report.errors.length, 3, `Expected 3 HTML link errors, got:\n${report.errors.join('\n')}`);
    assert.ok(report.errors.some((e) => e.includes('missing.png')), `missing.png not flagged: ${report.errors.join('; ')}`);
    assert.ok(report.errors.some((e) => e.includes('also-missing.svg')), `also-missing.svg not flagged: ${report.errors.join('; ')}`);
    assert.ok(report.errors.some((e) => e.includes('#missing-heading')), `#missing-heading not flagged: ${report.errors.join('; ')}`);
    assert.equal(report.errors.some((e) => e.includes('ignored.png')), false, `fenced code block should be ignored: ${report.errors.join('; ')}`);
  } finally {
    cleanupTempDir(dir);
  }
});

test('npm pack tarball includes RULE_TARGETS sources, required assets/files, and no python caches', () => {
  const npmExecPath = process.env.npm_execpath;
  const useNpmExecPath = npmExecPath && /\.(c|m)?js$/i.test(npmExecPath) && fs.existsSync(npmExecPath);
  const raw = useNpmExecPath
    ? execFileSync(process.execPath, [npmExecPath, 'pack', '--dry-run', '--json'], {
        cwd: ROOT,
        encoding: 'utf8',
        timeout: 30000,
      })
    : execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['pack', '--dry-run', '--json'], {
        cwd: ROOT,
        encoding: 'utf8',
        timeout: 30000,
        shell: process.platform === 'win32',
      });

  const parsed = JSON.parse(raw);
  // npm <=11 returns an array ([{ files }]), npm 12+ returns an object map ({ pkgName: { files } }).
  const pkgEntry = Array.isArray(parsed)
    ? parsed[0]
    : parsed && typeof parsed === 'object'
      ? parsed['open-rattle'] || Object.values(parsed)[0]
      : null;
  assert.ok(
    pkgEntry && Array.isArray(pkgEntry.files),
    `Unexpected npm pack --dry-run --json shape: ${raw.slice(0, 200)}`
  );
  assert.equal(pkgEntry.name, 'open-rattle');
  const packedPaths = new Set(pkgEntry.files.map((f) => f.path.replace(/\\/g, '/')));

  for (const [targetName, spec] of Object.entries(RULE_TARGETS)) {
    const normalizedSource = spec.source.replace(/\\/g, '/');
    assert.ok(
      packedPaths.has(normalizedSource),
      `RULE_TARGETS[${targetName}] source missing from npm tarball: ${normalizedSource}`
    );
  }

  const requiredFiles = [
    'action.yml',
    'assets/icon.png',
    '.claude-plugin/icon.png',
    'cli/open-rattle.js',
    'scripts/probe-agents.js',
    'scripts/install-agent.js',
    'scripts/gemini-hooks.js',
    'scripts/live-sandbox-test.js',
    'hooks.json',
    'hooks/gemini-hooks.json',
    'rules/AGENTS.md',
    'rattle.toml',
    'install.sh',
    'install.ps1',
    'i18n/README.ko.md',
    'after-install.md',
    '__init__.py',
    'plugin.yaml',
  ];
  for (const relPath of requiredFiles) {
    assert.ok(packedPaths.has(relPath), `required file missing from npm tarball: ${relPath}`);
  }

  const excludedFiles = ['assets/demo.gif', 'assets/social-preview.png'];
  for (const relPath of excludedFiles) {
    assert.equal(packedPaths.has(relPath), false, `excluded file should not be in npm tarball: ${relPath}`);
  }
  const badMediaEntries = Array.from(packedPaths).filter((p) => p.startsWith('scripts/media/'));
  assert.deepEqual(badMediaEntries, []);

  const badPyEntries = Array.from(packedPaths).filter((p) => /__pycache__|\.pyc$/.test(p));
  assert.deepEqual(badPyEntries, []);
});

test('install-agent.js supports dry-run, write, skip without force, overwrite with force, manual, cursor, and auto', () => {
  const dir = makeTempDir();
  try {
    const dry = installAgent('windsurf', { cwd: dir, dryRun: true });
    assert.equal(dry.status, 'dry-run');
    assert.equal(dry.would_overwrite, false);
    assert.equal(fs.existsSync(dry.target), false);

    const installed = installAgent('windsurf', { cwd: dir });
    assert.equal(installed.status, 'installed');
    assert.equal(fs.existsSync(installed.target), true);

    fs.writeFileSync(installed.target, 'custom rule\n', 'utf8');
    const skipped = installAgent('windsurf', { cwd: dir });
    assert.equal(skipped.status, 'skipped');
    assert.equal(fs.readFileSync(installed.target, 'utf8'), 'custom rule\n');

    const forced = installAgent('windsurf', { cwd: dir, force: true });
    assert.equal(forced.status, 'installed');
    assert.equal(forced.overwritten, true);
    assert.notEqual(fs.readFileSync(installed.target, 'utf8'), 'custom rule\n');

    const manual = installAgent('claude', { cwd: dir });
    assert.equal(manual.status, 'manual');
    assert.ok(manual.install_cmd.length > 0);

    const cursorDry = installAgent('cursor', { cwd: dir, project: true, dryRun: true });
    assert.equal(cursorDry.status, 'dry-run');
    assert.equal(cursorDry.scope, 'project');
    assert.equal(fs.existsSync(cursorDry.target), false);

    const autoRes = installAgent('auto', {
      cwd: dir,
      probeOpts: {
        env: {},
        homeDir: dir,
        pathDirs: [],
        platform: 'linux',
        existsFn: (p) => p === path.join(dir, '.cursor') || p === path.join(dir, '.claude'),
      },
    });
    assert.equal(autoRes.mode, 'auto');
    assert.equal(autoRes.detected.length, 2);
    assert.equal(autoRes.actions.some((a) => a.id === 'cursor' && a.type === 'hooks'), true);
    assert.equal(autoRes.actions.some((a) => a.id === 'claude' && a.type === 'plugin'), true);
  } finally {
    cleanupTempDir(dir);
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
        assert.equal(typeof sessionHooks.generate, 'function');
        assert.equal(typeof sessionHooks.idle, 'function');
        assert.equal(typeof toolHooks['tool.execute.before'], 'function');
        assert.ok(logs.some((m) => m.includes('open-rattle active')));

        // generate hook injects ruleset when active and deduplicates
        const genOut = { system: [{ type: 'text', text: 'BASE' }] };
        await sessionHooks.generate({ cwd: dir }, genOut);
        assert.equal(genOut.system.length, 2);
        assert.match(genOut.system[1].text, /OPEN-RATTLE MODE ACTIVE — level: strict/);
        await sessionHooks.generate({ cwd: dir }, genOut);
        assert.equal(genOut.system.length, 2);

        // V2 idle hook stays silent with no contract and logs warning when contract fails
        const logsBeforeIdle = logs.length;
        await sessionHooks.idle({ cwd: dir });
        assert.equal(logs.length, logsBeforeIdle);

        const contractDir = path.join(dir, '.rattle');
        fs.mkdirSync(contractDir, { recursive: true });
        fs.writeFileSync(
          path.join(contractDir, 'contract.json'),
          JSON.stringify({ status: 'open', checks: { ready: false }, ensures: [] }),
          'utf8'
        );
        await sessionHooks.idle({ cwd: dir });
        assert.ok(logs.slice(logsBeforeIdle).some((m) => m.includes('open-rattle check FAILED')));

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

        // V1 session.idle advisory check: silent when no contract, warns when contract fails
        const emptyIdleDir = makeTempDir('open-rattle-idle-empty-');
        try {
          const v1CountBefore = v1Logs.length;
          await hooks.event({ event: { type: 'session.idle', properties: { cwd: emptyIdleDir } } });
          assert.equal(v1Logs.length, v1CountBefore);

          await hooks.event({ event: { type: 'session.idle', properties: { cwd: dir } } });
          const warnLogs = v1Logs.slice(v1CountBefore);
          assert.ok(warnLogs.some((e) => e.body.level === 'warn' && e.body.message.includes('open-rattle check FAILED')));
        } finally {
          cleanupTempDir(emptyIdleDir);
        }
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

    // Relative ./hooks/*.js rewritten cleanly without double quotes or placeholders
    const installedCmd = first.hooks.sessionStart[1].command;
    assert.equal(installedCmd.includes('""'), false);
    assert.equal(installedCmd.includes('./hooks/'), false);
    assert.equal(installedCmd.includes('OPEN_RATTLE_DIR'), false);
    assert.match(installedCmd, /^node ".*\/hooks\/rattle-activate\.js" --host cursor$/);
    assert.ok(Array.isArray(first.hooks.preToolUse) && first.hooks.preToolUse.length === 1);
    assert.match(first.hooks.preToolUse[0].command, /rattle-contract-guard\.js" --host cursor$/);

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

test('cli/open-rattle.js supports --version, init, check --json, mode, and doctor --json', () => {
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

    const expectedVersion = require(path.join(ROOT, 'package.json')).version;
    const ver = runNode([BIN, '--version'], { cwd: dir, env });
    assert.equal(ver.status, 0);
    assert.equal(ver.stdout.trim(), expectedVersion);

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

    // doctor --json reports package.json version and detected_agents array
    const doctor = runNode([BIN, 'doctor', '--json'], { cwd: dir, env });
    assert.equal(doctor.status, 0);
    const doctorJson = JSON.parse(doctor.stdout);
    assert.equal(doctorJson.version, expectedVersion);
    assert.equal(doctorJson.mode, 'strict');
    assert.equal(doctorJson.guard_enabled, true);
    assert.equal(doctorJson.ensures_enabled, true);
    assert.equal(Array.isArray(doctorJson.detected_agents), true);

    // check --json includes open_goals array
    assert.equal(Array.isArray(checkJson.open_goals), true);

    // detect --json returns all 16 agents
    const detect = runNode([BIN, 'detect', '--json'], { cwd: dir, env });
    assert.equal(detect.status, 0, detect.stderr);
    const detectJson = JSON.parse(detect.stdout);
    assert.equal(detectJson.length, 16);

    // install windsurf --dry-run does not create target file
    const installDry = runNode([BIN, 'install', 'windsurf', '--dry-run', '--json'], { cwd: dir, env });
    assert.equal(installDry.status, 0, installDry.stderr);
    const installDryJson = JSON.parse(installDry.stdout);
    assert.equal(installDryJson.status, 'dry-run');
    assert.equal(fs.existsSync(path.join(dir, '.windsurf', 'rules', 'open-rattle.md')), false);

    // contract init --issue TEST-1 writes .rattle/contract.json (with --force over existing)
    const cInit = runNode([BIN, 'contract', 'init', '--issue', 'TEST-1', '--force'], { cwd: dir, env });
    assert.equal(cInit.status, 0, cInit.stderr);
    const cJson = JSON.parse(fs.readFileSync(path.join(dir, '.rattle', 'contract.json'), 'utf8'));
    assert.equal(cJson.issue, 'TEST-1');
    assert.equal(cJson.status, 'open');
    assert.deepEqual(cJson.open_goals, []);

    // audit --json on clean & dirty temp git repo and file path mode
    const gitDir = path.join(dir, 'git-repo');
    fs.mkdirSync(gitDir, { recursive: true });
    const gitRun = (gitArgs) => {
      const r = spawnSync('git', gitArgs, { cwd: gitDir, encoding: 'utf8', timeout: 10000 });
      assert.equal(r.status, 0, `git ${gitArgs.join(' ')} failed: ${r.stderr}`);
      return r;
    };
    gitRun(['init']);
    gitRun(['config', 'user.email', 'test@example.com']);
    gitRun(['config', 'user.name', 'Test User']);
    const sampleFile = path.join(gitDir, 'app.test.js');
    fs.writeFileSync(sampleFile, 'const ok = 1;\n', 'utf8');
    gitRun(['add', 'app.test.js']);
    gitRun(['commit', '-m', 'init']);

    const auditClean = runNode([BIN, 'audit', '--json'], { cwd: gitDir, env });
    assert.equal(auditClean.status, 0, auditClean.stdout);
    const auditCleanJson = JSON.parse(auditClean.stdout);
    assert.equal(auditCleanJson.ok, true);
    assert.equal(auditCleanJson.findings.length, 0);

    const skipToken = '.' + 'skip';
    fs.writeFileSync(sampleFile, `test${skipToken}('dirty', () => {});\n`, 'utf8');
    const auditDirty = runNode([BIN, 'audit', '--json'], { cwd: gitDir, env });
    assert.equal(auditDirty.status, 1);
    const auditDirtyJson = JSON.parse(auditDirty.stdout);
    assert.equal(auditDirtyJson.ok, false);
    assert.ok(auditDirtyJson.findings.some((f) => f.id === 'test-skip'));

    const auditFileMode = runNode([BIN, 'audit', 'app.test.js', '--json'], { cwd: gitDir, env });
    assert.equal(auditFileMode.status, 1);
    const auditFileJson = JSON.parse(auditFileMode.stdout);
    assert.equal(auditFileJson.ok, false);
    assert.ok(auditFileJson.findings.some((f) => f.id === 'test-skip'));
  } finally {
    cleanupTempDir(dir);
  }
});

test('gemini-hooks.js installs idempotently, preserves siblings, uninstalls cleanly, and rejects malformed JSON', () => {
  const geminiHooks = require(path.join(ROOT, 'scripts', 'gemini-hooks.js'));
  const dir = makeTempDir('open-rattle-gemini-');
  try {
    const settingsFile = path.join(dir, '.gemini', 'settings.json');
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
    fs.writeFileSync(
      settingsFile,
      JSON.stringify(
        {
          theme: 'Default',
          hooks: {
            BeforeTool: [{ matcher: 'bash', hooks: [{ type: 'command', command: 'echo sibling' }] }],
          },
        },
        null,
        2
      ),
      'utf8'
    );

    const first = geminiHooks.install('project', dir);
    assert.equal(first.path, settingsFile);
    assert.equal(first.hooks.BeforeTool.length, 2);
    assert.equal(first.hooks.SessionStart.length, 1);
    assert.equal(first.hooks.BeforeAgent.length, 1);
    assert.equal(first.hooks.SubagentStart.length, 1);
    assert.equal(first.hooks.AfterAgent.length, 1);
    // Verify all timeouts are in milliseconds (>= 1000)
    for (const [ev, groups] of Object.entries(first.hooks)) {
      for (const g of groups) {
        for (const h of g.hooks || []) {
          if (h.timeout !== undefined) {
            assert.ok(h.timeout >= 1000, `${ev} timeout must be >= 1000 ms, got ${h.timeout}`);
          }
        }
      }
    }

    const second = geminiHooks.install('project', dir);
    assert.equal(second.hooks.BeforeTool.length, 2);
    assert.equal(second.hooks.SessionStart.length, 1);
    assert.equal(second.hooks.BeforeAgent.length, 1);
    assert.equal(second.hooks.SubagentStart.length, 1);
    const saved = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    assert.equal(saved.theme, 'Default');

    const uninstalled = geminiHooks.uninstall('project', dir);
    assert.equal(uninstalled.changed, true);
    assert.equal(uninstalled.removed, false);
    const after = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    assert.equal(after.theme, 'Default');
    assert.equal(after.hooks.BeforeTool.length, 1);
    assert.equal(after.hooks.SessionStart, undefined);
    assert.equal(after.hooks.BeforeAgent, undefined);
    assert.equal(after.hooks.SubagentStart, undefined);
    assert.equal(after.hooks.AfterAgent, undefined);

    fs.writeFileSync(settingsFile, '{ broken json', 'utf8');
    assert.throws(() => geminiHooks.install('project', dir), SyntaxError);
    assert.throws(() => geminiHooks.uninstall('project', dir), SyntaxError);
  } finally {
    cleanupTempDir(dir);
  }
});

test('installAgent(all) configures detected direct hooks and lists manual plugin commands', () => {
  const dir = makeTempDir('open-rattle-install-all-');
  try {
    const fakeHome = path.join(dir, 'home');
    fs.mkdirSync(path.join(fakeHome, '.cursor'), { recursive: true });
    fs.mkdirSync(path.join(fakeHome, '.gemini'), { recursive: true });
    fs.mkdirSync(path.join(fakeHome, '.claude'), { recursive: true });
    const res = installAgent('all', {
      cwd: dir,
      dryRun: true,
      env: { HOME: fakeHome, GEMINI_CLI_HOME: path.join(fakeHome, '.gemini') },
      probeOpts: {
        env: {},
        homeDir: fakeHome,
        pathDirs: [],
        platform: 'linux',
        existsFn: (p) =>
          p === path.join(fakeHome, '.cursor') ||
          p === path.join(fakeHome, '.gemini') ||
          p === path.join(fakeHome, '.claude'),
      },
    });
    assert.equal(res.mode, 'all');
    assert.equal(res.status, 'dry-run');
    assert.equal(res.installed.some((i) => i.agent === 'cursor'), true);
    assert.equal(res.installed.some((i) => i.agent === 'gemini'), true);
    assert.equal(res.manual.some((m) => m.id === 'claude'), true);
  } finally {
    cleanupTempDir(dir);
  }
});

test('probe-agents.js and install-agent.js emit local-directory agy plugin install syntax', () => {
  const { PLUGIN_COMMANDS } = require(path.join(ROOT, 'scripts', 'install-agent.js'));
  const agySpec = AGENT_SPECS.find((s) => s.id === 'antigravity');
  assert.ok(agySpec, 'antigravity spec missing from AGENT_SPECS');
  assert.equal(
    agySpec.install_cmd.includes('agy plugin install jjongguet/open-rattle'),
    false,
    'probe-agents.js must not emit broken agy plugin install slug syntax'
  );
  assert.match(agySpec.install_cmd, /agy plugin install ~\/\.local\/share\/open-rattle/);
  assert.equal(
    PLUGIN_COMMANDS.antigravity.includes('agy plugin install jjongguet/open-rattle'),
    false,
    'install-agent.js must not emit broken agy plugin install slug syntax'
  );
  assert.match(PLUGIN_COMMANDS.antigravity, /agy plugin install ~\/\.local\/share\/open-rattle/);
});

test('action.yml defines composite GitHub Action referencing cli/open-rattle.js', () => {
  const actionPath = path.join(ROOT, 'action.yml');
  assert.equal(fs.existsSync(actionPath), true);
  const raw = fs.readFileSync(actionPath, 'utf8');
  assert.match(raw, /^name:\s*["']?open-rattle contract audit["']?$/m);
  assert.match(raw, /using:\s*["']?composite["']?/);
  assert.match(raw, /diff_ref:/);
  assert.match(raw, /paths:/);
  assert.match(raw, /strict:/);
  assert.match(raw, /run_check:/);
  assert.match(raw, /audit_exit_code:/);
  assert.match(raw, /cli\/open-rattle\.js/);

  const pyCheck = spawnSync(
    'python3',
    ['-c', 'import yaml, sys; data = yaml.safe_load(open(sys.argv[1], encoding="utf-8")); assert data["runs"]["using"] == "composite"; assert "audit_exit_code" in data["outputs"]', actionPath],
    { encoding: 'utf8', timeout: 10000 }
  );
  if (pyCheck.status !== 0 && !/No module named ['"]yaml['"]/.test(pyCheck.stderr || '')) {
    assert.fail(`action.yml YAML parse failed: ${pyCheck.stderr || pyCheck.stdout}`);
  }
});

test('scripts/live-sandbox-test.js supports --help and rejects invalid --agents', () => {
  const scriptPath = path.join(ROOT, 'scripts', 'live-sandbox-test.js');
  const helpRes = spawnSync(process.execPath, [scriptPath, '--help'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(helpRes.status, 0);
  assert.match(helpRes.stdout, /live-sandbox-test/);
  assert.match(helpRes.stdout, /--agents/);

  const badRes = spawnSync(process.execPath, [scriptPath, '--agents', 'bogus-agent'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(badRes.status, 1);
  assert.match(badRes.stderr, /Unknown agent/);
});

test('OpenCode setup() handles missing input.cwd, OPEN_RATTLE_STATE_DIR, corrupt config, deactivation, and strips bypass hint', async () => {
  const dir = makeTempDir('open-rattle-oc-fixes-');
  try {
    const stateDir = path.join(dir, 'custom-state');
    const xdgCfg = path.join(dir, 'xdg-cfg');
    const cfgPath = path.join(xdgCfg, 'open-rattle', 'config.json');
    fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
    fs.writeFileSync(cfgPath, '{ broken json', 'utf8');

    const mod = await import(pathToFileURL(OPENCODE_PLUGIN_PATH).href);
    const plugin = mod.default;

    await withEnv(
      {
        XDG_CONFIG_HOME: xdgCfg,
        OPEN_RATTLE_STATE_DIR: stateDir,
        OPEN_RATTLE_DEFAULT_MODE: 'strict',
        OPEN_RATTLE_BYPASS: undefined,
        OPEN_RATTLE_GUARD: undefined,
      },
      async () => {
        const registeredCommands = {};
        const toolHooks = {};
        const commandHooks = {};
        const sessionHooks = {};
        const logs = [];
        await plugin.setup({
          directory: dir,
          commands: { register: async (c) => { registeredCommands[c.name] = c; } },
          command: { hook: async (name, fn) => { commandHooks[name] = fn; } },
          session: { hook: async (name, fn) => { sessionHooks[name] = fn; } },
          tool: { hook: async (name, fn) => { toolHooks[name] = fn; } },
          log: (msg) => logs.push(msg),
        });

        // Tool hook with missing input.cwd must not throw ReferenceError: baseDir is not defined
        const skipToken = '.' + 'skip';
        let caughtMessage = '';
        try {
          await toolHooks['tool.execute.before'](
            { tool: 'Write' },
            { args: { file_path: 'a.test.js', content: `test${skipToken}('x', () => {});\n` } }
          );
        } catch (err) {
          caughtMessage = err.message;
        }
        assert.match(caughtMessage, /open-rattle \(strict\)/);
        assert.equal(caughtMessage.includes('OPEN_RATTLE_BYPASS'), false);

        // Mode switch writes to OPEN_RATTLE_STATE_DIR instead of $XDG_CONFIG_HOME/opencode
        const switchRes = await registeredCommands['open-rattle'].execute('lite');
        assert.equal(switchRes.mode, 'lite');
        assert.equal(fs.readFileSync(path.join(stateDir, '.open-rattle-active'), 'utf8').trim(), 'lite');
        assert.equal(fs.existsSync(path.join(xdgCfg, 'opencode', '.open-rattle-active')), false);

        // Corrupt config.json returns clean error instead of crashing
        const badDefault = await registeredCommands['open-rattle'].execute('default full');
        assert.equal(badDefault.action, 'error');
        assert.match(badDefault.message, /Failed to save open-rattle default mode/);

        // Deactivation via setup() command hook & prompt hook
        await commandHooks['command.execute.before']({ command: '/stop', arguments: 'open-rattle' });
        assert.equal(fs.readFileSync(path.join(stateDir, '.open-rattle-active'), 'utf8').trim(), 'off');

        await registeredCommands['open-rattle'].execute('strict');
        await sessionHooks.prompt({ prompt: 'normal mode' });
        assert.equal(fs.readFileSync(path.join(stateDir, '.open-rattle-active'), 'utf8').trim(), 'off');

        // Deactivation via server() command.execute.before without leading '/' bug
        const hooks = await plugin.server({ directory: dir });
        await registeredCommands['open-rattle'].execute('full');
        await hooks['command.execute.before']({ command: 'stop', arguments: 'rattle' });
        assert.equal(fs.readFileSync(path.join(stateDir, '.open-rattle-active'), 'utf8').trim(), 'off');

        // formatContractCheckFailure reports immutable_violations clearly instead of "0 failed"
        const immDir = path.join(dir, 'imm-repo');
        fs.mkdirSync(path.join(immDir, 'tests'), { recursive: true });
        const gitRun = (gitArgs) => {
          const r = spawnSync('git', gitArgs, { cwd: immDir, encoding: 'utf8', timeout: 10000 });
          assert.equal(r.status, 0, `git ${gitArgs.join(' ')} failed: ${r.stderr}`);
        };
        gitRun(['init']);
        gitRun(['config', 'user.email', 'test@example.com']);
        gitRun(['config', 'user.name', 'Test User']);
        fs.writeFileSync(path.join(immDir, 'tests', 'a.test.js'), 'const a = 1;\n', 'utf8');
        fs.writeFileSync(path.join(immDir, 'rattle.toml'), 'mode = "strict"\nimmutable_tests = true\n', 'utf8');
        gitRun(['add', '.']);
        gitRun(['commit', '-m', 'init']);
        fs.writeFileSync(path.join(immDir, 'tests', 'a.test.js'), 'const a = 2;\n', 'utf8');

        await registeredCommands['open-rattle'].execute('strict');
        const logsBeforeImm = logs.length;
        await sessionHooks.idle({ cwd: immDir });
        const immMsg = logs.slice(logsBeforeImm).join('\n');
        assert.match(immMsg, /immutable path violation\(s\): tests\/a\.test\.js/);
        assert.equal(immMsg.includes('0 failed'), false);
      }
    );
  } finally {
    cleanupTempDir(dir);
  }
});

test('Copilot/Goose manifests omit invalid commands/ path pointing at Gemini TOML files', () => {
  const rootPlugin = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugin.json'), 'utf8'));
  const ghPlugin = JSON.parse(fs.readFileSync(path.join(ROOT, '.github', 'plugin', 'plugin.json'), 'utf8'));
  const ghMarket = JSON.parse(fs.readFileSync(path.join(ROOT, '.github', 'plugin', 'marketplace.json'), 'utf8'));

  assert.equal('commands' in rootPlugin, false);
  assert.equal('commands' in ghPlugin, false);
  assert.equal('commands' in ghMarket.plugins[0], false);
  assert.equal(rootPlugin.skills, 'skills/');
  assert.equal(ghPlugin.skills, 'skills/');
  assert.equal(ghMarket.plugins[0].skills, 'skills/');
});

test('install.sh --dry-run is strictly zero-mutation and install.ps1 avoids ASCII/substring/batch hazards', () => {
  if (process.platform !== 'win32') {
    const dir = makeTempDir('open-rattle-install-dry-');
    try {
      const installHome = path.join(dir, 'nested', 'install-home');
      const binDir = path.join(dir, 'nested', 'bin');
      const res = spawnSync('bash', [path.join(ROOT, 'install.sh'), '--dry-run'], {
        env: {
          ...process.env,
          OPEN_RATTLE_HOME: installHome,
          OPEN_RATTLE_BIN_DIR: binDir,
        },
        encoding: 'utf8',
        timeout: 10000,
      });
      assert.equal(res.status, 0, res.stderr);
      assert.match(res.stdout, /\[dry-run\]/);
      assert.match(res.stdout, /No files modified/);
      assert.equal(fs.existsSync(path.join(dir, 'nested')), false, 'install.sh --dry-run must not touch disk');
    } finally {
      cleanupTempDir(dir);
    }
  }

  const ps1 = fs.readFileSync(path.join(ROOT, 'install.ps1'), 'utf8');
  assert.equal(ps1.includes('-Encoding ASCII'), false);
  assert.match(ps1, /UTF8Encoding\]::new\(\$false\)/);
  assert.match(ps1, /chcp 65001/);
  assert.match(ps1, /-replace '%', '%%'/);
  assert.equal(ps1.includes('-notlike "*$BinDir*"'), false);
  assert.match(ps1, /-split ';'/);
  assert.match(ps1, /--dry-run/);
});
