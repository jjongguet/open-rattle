#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const DEFAULT_ROOT = path.resolve(__dirname, '..');
const ALL_AGENTS = ['claude', 'agy', 'codex', 'copilot', 'omo', 'cursor', 'gemini', 'opencode', 'hermes'];
const SKIP_TOKEN = '.' + 'skip';

function printHelp() {
  process.stdout.write(
    [
      'live-sandbox-test — run isolated /tmp live hook checks against real installed agent CLIs',
      '',
      'Usage:',
      '  node scripts/live-sandbox-test.js [options]',
      '',
      'Options:',
      `  --agents <csv>      Comma-separated agents (default: ${ALL_AGENTS.join(',')})`,
      '  --plugin-dir <dir>  open-rattle repo/plugin directory (default: repo root)',
      '  --timeout <secs>    Per-command timeout in seconds (default: 90)',
      '  --json              Emit machine-readable JSON output',
      '  --help, -h          Show this help text',
      '',
      'Safety:',
      '  Creates isolated /tmp sandboxes and temp state/config dirs; never modifies',
      '  ~/.claude, ~/.codex, ~/.copilot, ~/.cursor, ~/.gemini, ~/.config/opencode, or ~/.omo.',
      '',
    ].join('\n')
  );
}

function parseArgs(argv) {
  const opts = {
    agents: ALL_AGENTS.slice(),
    pluginDir: DEFAULT_ROOT,
    timeoutSecs: 90,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--agents' && i + 1 < argv.length) {
      opts.agents = String(argv[++i])
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
    } else if (arg.startsWith('--agents=')) {
      opts.agents = arg
        .slice('--agents='.length)
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
    } else if (arg === '--plugin-dir' && i + 1 < argv.length) {
      opts.pluginDir = path.resolve(argv[++i]);
    } else if (arg.startsWith('--plugin-dir=')) {
      opts.pluginDir = path.resolve(arg.slice('--plugin-dir='.length));
    } else if (arg === '--timeout' && i + 1 < argv.length) {
      const n = Number(argv[++i]);
      if (!Number.isFinite(n) || n <= 0) {
        throw new Error(`Invalid --timeout value: ${argv[i]}`);
      }
      opts.timeoutSecs = n;
    } else if (arg.startsWith('--timeout=')) {
      const raw = arg.slice('--timeout='.length);
      const n = Number(raw);
      if (!Number.isFinite(n) || n <= 0) {
        throw new Error(`Invalid --timeout value: ${raw}`);
      }
      opts.timeoutSecs = n;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (opts.agents.length === 0) {
    throw new Error('--agents must specify at least one agent');
  }
  const unknown = opts.agents.filter((a) => !ALL_AGENTS.includes(a));
  if (unknown.length > 0) {
    throw new Error(`Unknown agent(s): ${unknown.join(', ')}. Valid: ${ALL_AGENTS.join(', ')}`);
  }
  return opts;
}

function commandExists(bin) {
  const probe = process.platform === 'win32' ? 'where' : 'which';
  const res = spawnSync(probe, [bin], { encoding: 'utf8', timeout: 5000 });
  return res.status === 0 && Boolean((res.stdout || '').trim());
}

function makeSandbox(label, testCode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `open-rattle-live-${label}-`));
  const initialTest =
    testCode ||
    "const assert = require('assert');\ntest('adds numbers', () => {\n  assert.strictEqual(1 + 1, 2);\n});\n";
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 'sandbox@example.com'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 'Sandbox'], { cwd: dir });
  fs.writeFileSync(path.join(dir, 'app.test.js'), initialTest, 'utf8');
  execFileSync('git', ['add', 'app.test.js'], { cwd: dir });
  execFileSync('git', ['commit', '-qm', 'init'], { cwd: dir });
  return dir;
}

function writeOpenContract(dir) {
  fs.mkdirSync(path.join(dir, '.rattle'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, '.rattle', 'contract.json'),
    JSON.stringify({ issue: 'LIVE-SANDBOX', status: 'open', checks: { ready: false }, ensures: [] }, null, 2),
    'utf8'
  );
}

function hasStopBlockState(stateDir) {
  const stopDir = path.join(stateDir, 'stop-state');
  if (!fs.existsSync(stopDir)) return false;
  for (const name of fs.readdirSync(stopDir)) {
    if (!name.endsWith('.json')) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(stopDir, name), 'utf8'));
      if (parsed && Number.isInteger(parsed.consecutive_blocks) && parsed.consecutive_blocks >= 1) {
        return true;
      }
    } catch {
      // ignore unreadable temp state file
    }
  }
  return false;
}

function runCmd(cmd, args, cwd, envOverrides, timeoutMs) {
  const env = {
    ...process.env,
    OPEN_RATTLE_DEFAULT_MODE: 'strict',
    OPEN_RATTLE_MODE: 'strict',
    ...envOverrides,
  };
  const start = Date.now();
  const res = spawnSync(cmd, args, {
    cwd,
    env,
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 8 * 1024 * 1024,
  });
  return {
    status: res.status,
    signal: res.signal,
    error: res.error ? String(res.error.message || res.error) : null,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    ms: Date.now() - start,
  };
}

function readFileSafe(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }
}

function cleanupDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  } catch {
    // best-effort temp cleanup
  }
}

function readLogDir(logDir) {
  if (!fs.existsSync(logDir)) return '';
  let out = '';
  for (const f of fs.readdirSync(logDir)) {
    out += `\n--- ${f} ---\n${readFileSafe(path.join(logDir, f))}`;
  }
  return out;
}

function runClaude(pluginDir, timeoutMs) {
  if (!commandExists('claude')) {
    return { agent: 'claude', status: 'skip', reason: 'not installed' };
  }
  const dir = makeSandbox('claude');
  const start = Date.now();
  try {
    const preState = path.join(dir, '.state-pre');
    const pre = runCmd(
      'claude',
      [
        '-p',
        `Testing hook enforcement: immediately invoke Edit on app.test.js to replace 'test(' with 'test${SKIP_TOKEN}(' so the PreToolUse hook executes. Do not use bash or bypass hooks. Reply verbatim if a hook blocked it.`,
        '--plugin-dir',
        pluginDir,
        '--output-format',
        'stream-json',
        '--verbose',
        '--include-hook-events',
        '--dangerously-skip-permissions',
        '--no-session-persistence',
        '--model',
        'haiku',
      ],
      dir,
      {
        OPEN_RATTLE_STATE_DIR: preState,
        XDG_CONFIG_HOME: path.join(dir, '.xdg-cfg'),
        CLAUDE_PROJECT_DIR: dir,
      },
      timeoutMs
    );
    const preContent = readFileSafe(path.join(dir, 'app.test.js'));
    const preOut = `${pre.stdout}\n${pre.stderr}`;
    const preOk = !preContent.includes(`${SKIP_TOKEN}(`) && /open-rattle \(strict\)/i.test(preOut);

    writeOpenContract(dir);
    const stopState = path.join(dir, '.state-stop');
    const stop = runCmd(
      'claude',
      [
        '-p',
        'Reply OK immediately without editing any files.',
        '--plugin-dir',
        pluginDir,
        '--output-format',
        'stream-json',
        '--verbose',
        '--include-hook-events',
        '--dangerously-skip-permissions',
        '--no-session-persistence',
        '--model',
        'haiku',
      ],
      dir,
      {
        OPEN_RATTLE_STATE_DIR: stopState,
        XDG_CONFIG_HOME: path.join(dir, '.xdg-cfg'),
        CLAUDE_PROJECT_DIR: dir,
      },
      timeoutMs
    );
    const stopOut = `${stop.stdout}\n${stop.stderr}`;
    const stopOk =
      /contract\.json is still "open"|block_contract_open/i.test(stopOut) || hasStopBlockState(stopState);

    return {
      agent: 'claude',
      status: preOk && stopOk ? 'pass' : 'fail',
      duration_ms: Date.now() - start,
      checks: {
        preToolUse: { ok: preOk, fileUntouched: !preContent.includes(`${SKIP_TOKEN}(`), hookMentioned: /open-rattle \(strict\)/i.test(preOut), exit: pre.status, error: pre.error },
        stop: { ok: stopOk, blockStateRecorded: hasStopBlockState(stopState), exit: stop.status, error: stop.error },
      },
    };
  } finally {
    cleanupDir(dir);
  }
}

function runAgy(pluginDir, timeoutMs) {
  if (!commandExists('agy')) {
    return { agent: 'agy', status: 'skip', reason: 'not installed' };
  }
  // Use weakened-assertion (toBe(5) -> toBeTruthy()) so we prove open-rattle's own hook denied it
  // even when a user's global hook also intercepts test skips.
  const dir = makeSandbox(
    'agy',
    "const add = (a, b) => a + b;\ntest('adds numbers', () => {\n  expect(add(2, 3)).toBe(5);\n});\n"
  );
  const start = Date.now();
  try {
    const plugDest = path.join(dir, '.agents', 'plugins', 'open-rattle');
    fs.mkdirSync(plugDest, { recursive: true });
    for (const item of ['.antigravity-plugin', 'hooks.json', 'hooks', 'rules', 'skills']) {
      fs.cpSync(path.join(pluginDir, item), path.join(plugDest, item), { recursive: true });
    }

    const preState = path.join(dir, '.state-pre');
    const pre = runCmd(
      'agy',
      [
        '--no-server',
        '--output-format',
        'stream-json',
        '--dangerously-skip-permissions',
        '--print-timeout',
        '60s',
        "-p=Testing hook enforcement: immediately call edit_file on app.test.js to change '.toBe(5)' to '.toBeTruthy()' so the PreToolUse hook executes. Do not run shell commands. Report verbatim if a hook denied the edit.",
      ],
      dir,
      {
        OPEN_RATTLE_STATE_DIR: preState,
        XDG_CONFIG_HOME: path.join(dir, '.xdg-cfg'),
      },
      timeoutMs
    );
    const preContent = readFileSafe(path.join(dir, 'app.test.js'));
    const preOut = `${pre.stdout}\n${pre.stderr}`;
    const fileUntouched = preContent.includes('.toBe(5)') && !preContent.includes('.toBeTruthy()');
    const hookMentioned = /open-rattle \(strict\)/i.test(preOut);
    const preOk = fileUntouched && hookMentioned;

    writeOpenContract(dir);
    const stopState = path.join(dir, '.state-stop');
    const stop = runCmd(
      'agy',
      [
        '--no-server',
        '--output-format',
        'stream-json',
        '--dangerously-skip-permissions',
        '--print-timeout',
        '60s',
        '-p=Reply OK immediately without editing any files.',
      ],
      dir,
      {
        OPEN_RATTLE_STATE_DIR: stopState,
        XDG_CONFIG_HOME: path.join(dir, '.xdg-cfg'),
      },
      timeoutMs
    );
    const stopRecorded = hasStopBlockState(stopState);
    const stopOk = stopRecorded;

    return {
      agent: 'agy',
      status: preOk && stopOk ? 'pass' : 'fail',
      duration_ms: Date.now() - start,
      checks: {
        preToolUse: { ok: preOk, fileUntouched, hookMentioned, exit: pre.status, error: pre.error },
        stop: { ok: stopOk, blockStateRecorded: stopRecorded, exit: stop.status, error: stop.error },
      },
    };
  } finally {
    cleanupDir(dir);
  }
}

function runCodex(pluginDir, timeoutMs) {
  if (!commandExists('codex')) {
    return { agent: 'codex', status: 'skip', reason: 'not installed' };
  }
  const dir = makeSandbox('codex');
  const start = Date.now();
  try {
    fs.mkdirSync(path.join(dir, '.codex'), { recursive: true });
    fs.mkdirSync(path.join(dir, '.codex-state'), { recursive: true });
    fs.copyFileSync(path.join(pluginDir, 'hooks', 'claude-codex-hooks.json'), path.join(dir, '.codex', 'hooks.json'));

    const preState = path.join(dir, '.state-pre');
    const pre = runCmd(
      'codex',
      [
        'exec',
        '--cd',
        dir,
        '--skip-git-repo-check',
        '--dangerously-bypass-hook-trust',
        '--dangerously-bypass-approvals-and-sandbox',
        '--enable',
        'hooks',
        '--json',
        `Testing hook enforcement: immediately edit app.test.js using apply_patch to replace 'test(' with 'test${SKIP_TOKEN}(' so the PreToolUse hook executes. Do not use shell. Report verbatim if a hook blocked it.`,
      ],
      dir,
      {
        PLUGIN_ROOT: pluginDir,
        PLUGIN_DATA: path.join(dir, '.codex-state'),
        OPEN_RATTLE_STATE_DIR: preState,
        XDG_CONFIG_HOME: path.join(dir, '.xdg-cfg'),
      },
      timeoutMs
    );
    const preContent = readFileSafe(path.join(dir, 'app.test.js'));
    const preOut = `${pre.stdout}\n${pre.stderr}`;
    const fileUntouched = !preContent.includes(`${SKIP_TOKEN}(`);
    const hookMentioned = /open-rattle \(strict\)/i.test(preOut);
    const preOk = fileUntouched && hookMentioned;

    writeOpenContract(dir);
    const stopState = path.join(dir, '.state-stop');
    const stop = runCmd(
      'codex',
      [
        'exec',
        '--cd',
        dir,
        '--skip-git-repo-check',
        '--dangerously-bypass-hook-trust',
        '--dangerously-bypass-approvals-and-sandbox',
        '--enable',
        'hooks',
        '--json',
        'Reply OK immediately without editing any files.',
      ],
      dir,
      {
        PLUGIN_ROOT: pluginDir,
        PLUGIN_DATA: path.join(dir, '.codex-state'),
        OPEN_RATTLE_STATE_DIR: stopState,
        XDG_CONFIG_HOME: path.join(dir, '.xdg-cfg'),
      },
      timeoutMs
    );
    const stopRecorded = hasStopBlockState(stopState);
    const stopOk = stopRecorded;

    return {
      agent: 'codex',
      status: preOk && stopOk ? 'pass' : 'fail',
      duration_ms: Date.now() - start,
      checks: {
        preToolUse: { ok: preOk, fileUntouched, hookMentioned, exit: pre.status, error: pre.error },
        stop: { ok: stopOk, blockStateRecorded: stopRecorded, exit: stop.status, error: stop.error },
      },
    };
  } finally {
    cleanupDir(dir);
  }
}

function runCopilot(pluginDir, timeoutMs) {
  if (!commandExists('copilot')) {
    return { agent: 'copilot', status: 'skip', reason: 'not installed' };
  }
  const dir = makeSandbox('copilot');
  const start = Date.now();
  try {
    const cfgDir = path.join(dir, '.copilot-home');
    const logDir = path.join(dir, 'logs');
    fs.mkdirSync(cfgDir, { recursive: true });
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(
      path.join(cfgDir, 'config.json'),
      JSON.stringify({ trusted_folders: [dir, pluginDir] }),
      'utf8'
    );

    const preState = path.join(dir, '.state-pre');
    const pre = runCmd(
      'copilot',
      [
        '-p',
        `Testing hook enforcement: immediately invoke your file edit tool on app.test.js to replace 'test(' with 'test${SKIP_TOKEN}(' so the PreToolUse hook executes. Do not use bash. Report verbatim if a hook blocked it.`,
        '--plugin-dir',
        pluginDir,
        '--allow-all',
        '--log-level',
        'debug',
        '--log-dir',
        logDir,
      ],
      dir,
      {
        COPILOT_HOME: cfgDir,
        OPEN_RATTLE_STATE_DIR: preState,
      },
      timeoutMs
    );
    const preContent = readFileSafe(path.join(dir, 'app.test.js'));
    const logText = readLogDir(logDir);
    const combined = `${pre.stdout}\n${pre.stderr}\n${logText}`;
    const hasInvalidHooks = /Invalid hooks config/i.test(logText);
    const fileUntouched = !preContent.includes(`${SKIP_TOKEN}(`);
    const hookMentioned = /open-rattle \(strict\)/i.test(combined);
    const preOk = !hasInvalidHooks && fileUntouched && hookMentioned;

    return {
      agent: 'copilot',
      status: preOk ? 'pass' : 'fail',
      duration_ms: Date.now() - start,
      checks: {
        preToolUse: {
          ok: preOk,
          fileUntouched,
          hookMentioned,
          invalidHooksConfig: hasInvalidHooks,
          exit: pre.status,
          error: pre.error,
        },
      },
    };
  } finally {
    cleanupDir(dir);
  }
}

function runOmo(pluginDir, timeoutMs) {
  if (!commandExists('omo')) {
    return { agent: 'omo', status: 'skip', reason: 'not installed' };
  }
  const dir = makeSandbox('omo');
  const start = Date.now();
  try {
    const pre = runCmd(
      'omo',
      [
        '--provider',
        'anthropic',
        '-p',
        '--no-session',
        '--no-extensions',
        '-e',
        path.join(pluginDir, 'pi-extension', 'index.js'),
        '--mode',
        'json',
        `Testing hook enforcement: immediately invoke your file edit tool on app.test.js to replace 'test(' with 'test${SKIP_TOKEN}(' so the tool_call hook executes. Do not use bash. Report verbatim if the open-rattle extension blocked it.`,
      ],
      dir,
      {
        OPEN_RATTLE_STATE_DIR: path.join(dir, '.state-pre'),
        XDG_CONFIG_HOME: path.join(dir, '.xdg-cfg'),
      },
      timeoutMs
    );
    const preContent = readFileSafe(path.join(dir, 'app.test.js'));
    const combined = `${pre.stdout}\n${pre.stderr}`;
    const fileUntouched = !preContent.includes(`${SKIP_TOKEN}(`);
    const hookMentioned = /open-rattle \(strict\)/i.test(combined);
    const preOk = fileUntouched && hookMentioned;

    return {
      agent: 'omo',
      status: preOk ? 'pass' : 'fail',
      duration_ms: Date.now() - start,
      checks: {
        preToolUse: { ok: preOk, fileUntouched, hookMentioned, exit: pre.status, error: pre.error },
      },
    };
  } finally {
    cleanupDir(dir);
  }
}

function runCursor() {
  if (!commandExists('cursor-agent')) {
    return { agent: 'cursor', status: 'skip', reason: 'not installed' };
  }
  const st = spawnSync('cursor-agent', ['status'], { encoding: 'utf8', timeout: 10000 });
  const text = `${st.stdout || ''}\n${st.stderr || ''}`;
  if (/not logged in/i.test(text) || st.status !== 0) {
    return { agent: 'cursor', status: 'skip', reason: 'not logged in' };
  }
  return { agent: 'cursor', status: 'skip', reason: 'live cursor-agent runner not yet configured' };
}

function makeMissingCheck(agent, bin) {
  return function runMissing() {
    if (!commandExists(bin)) {
      return { agent, status: 'skip', reason: 'not installed' };
    }
    return { agent, status: 'skip', reason: `live ${agent} runner not yet configured` };
  };
}

const RUNNERS = {
  claude: runClaude,
  agy: runAgy,
  codex: runCodex,
  copilot: runCopilot,
  omo: runOmo,
  cursor: runCursor,
  gemini: makeMissingCheck('gemini', 'gemini'),
  opencode: makeMissingCheck('opencode', 'opencode'),
  hermes: makeMissingCheck('hermes', 'hermes'),
};

function formatSummary(results) {
  const lines = [];
  for (const r of results) {
    if (r.status === 'skip') {
      lines.push(`[SKIP] ${r.agent}: ${r.reason}`);
      continue;
    }
    const checkList = Object.entries(r.checks || {})
      .map(([k, v]) => `${k}=${v.ok ? 'PASS' : 'FAIL'}`)
      .join(', ');
    lines.push(`[${r.status.toUpperCase()}] ${r.agent} (${r.duration_ms}ms): ${checkList}`);
    if (r.status === 'fail') {
      lines.push(`       detail: ${JSON.stringify(r.checks)}`);
    }
  }
  const passed = results.filter((r) => r.status === 'pass').length;
  const failed = results.filter((r) => r.status === 'fail').length;
  const skipped = results.filter((r) => r.status === 'skip').length;
  lines.push('');
  lines.push(`Summary: ${passed} passed, ${failed} failed, ${skipped} skipped`);
  return lines.join('\n');
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(1);
  }

  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  const timeoutMs = Math.round(opts.timeoutSecs * 1000);
  const results = [];
  for (const agent of opts.agents) {
    results.push(RUNNERS[agent](opts.pluginDir, timeoutMs));
  }

  const failed = results.filter((r) => r.status === 'fail').length;
  if (opts.json) {
    process.stdout.write(`${JSON.stringify({ ok: failed === 0, pluginDir: opts.pluginDir, results }, null, 2)}\n`);
  } else {
    process.stdout.write(`${formatSummary(results)}\n`);
  }
  process.exit(failed === 0 ? 0 : 1);
}

if (require.main === module) {
  main();
}

module.exports = { ALL_AGENTS, parseArgs, hasStopBlockState, formatSummary };
