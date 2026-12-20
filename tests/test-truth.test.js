'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'cli', 'open-rattle.js');
const GUARD_SCRIPT = path.join(ROOT, 'hooks', 'rattle-contract-guard.js');

const {
  isTestCommand,
  parseTestRunnerOutput,
  evaluateTestRunnerTruth,
  getBaselinePath,
  loadBaseline,
  saveBaseline,
  clearBaseline,
  checkImmutablePaths,
} = require(path.join(ROOT, 'hooks', 'rattle-test-truth.js'));
const { parseSimpleRattleToml, runContractCheck, evaluateStop } = require(
  path.join(ROOT, 'hooks', 'rattle-ensures.js')
);
const {
  isRattleTomlFile,
  checkRattleTomlObject,
  evaluateShellCommand,
  evaluatePreTool,
  evaluateDiffText,
  auditFileContent,
} = require(GUARD_SCRIPT);

function makeTempDir(prefix = 'open-rattle-truth-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanupTempDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
}

function writeFile(root, relPath, content) {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  return full;
}

function initGitRepo(dir) {
  execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, stdio: 'ignore' });
  writeFile(dir, 'src/app.js', 'module.exports = () => 1;\n');
  writeFile(dir, 'tests/app.test.js', 'const assert = require("node:assert/strict");\nassert.strictEqual(1 + 1, 2);\n');
  execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });
}

function makeStopPayload(cwd, sessionId) {
  return {
    cwd,
    session_id: sessionId,
    termination_reason: 'NO_TOOL_CALL',
    fully_idle: true,
    last_assistant_message: `done ${sessionId}`,
  };
}

test('parseTestRunnerOutput parses node:test, TAP, Jest, Vitest, pytest, cargo, and go outputs', () => {
  const nodeSpec = [
    '\x1b[32m✔ adds numbers (0.5ms)\x1b[39m',
    'ℹ tests 10',
    'ℹ suites 2',
    'ℹ pass 8',
    'ℹ fail 0',
    'ℹ cancelled 0',
    'ℹ skipped 1',
    'ℹ todo 1',
    'ℹ duration_ms 45.12',
  ].join('\n');
  assert.deepEqual(parseTestRunnerOutput(nodeSpec), {
    runner: 'node:test',
    executed: 8,
    passed: 8,
    failed: 0,
    skipped: 1,
    todo: 1,
  });

  // Multiple chained node:test summaries (like npm test && npm test --prefix ...)
  const chained = [
    '# tests 5',
    '# pass 5',
    '# fail 0',
    '# skipped 0',
    '# todo 0',
    '# tests 3',
    '# pass 2',
    '# fail 0',
    '# skipped 1',
    '# todo 0',
  ].join('\n');
  assert.deepEqual(parseTestRunnerOutput(chained), {
    runner: 'node:test',
    executed: 7,
    passed: 7,
    failed: 0,
    skipped: 1,
    todo: 0,
  });

  // Raw TAP stream
  const rawTap = [
    'TAP version 13',
    '1..3',
    'ok 1 - works',
    'ok 2 - later # SKIP not ready',
    'not ok 3 - soon # TODO fixme',
  ].join('\n');
  assert.deepEqual(parseTestRunnerOutput(rawTap), {
    runner: 'tap',
    executed: 1,
    passed: 1,
    failed: 0,
    skipped: 1,
    todo: 1,
  });

  // Jest
  const jestOut = 'Test Suites: 1 passed, 1 total\nTests:       2 skipped, 1 todo, 7 passed, 10 total\n';
  assert.deepEqual(parseTestRunnerOutput(jestOut), {
    runner: 'jest',
    executed: 7,
    passed: 7,
    failed: 0,
    skipped: 2,
    todo: 1,
  });

  // Vitest
  const vitestOut = ' Test Files  1 passed (1)\n      Tests  1 failed | 2 skipped | 3 passed (6)\n';
  assert.deepEqual(parseTestRunnerOutput(vitestOut), {
    runner: 'vitest',
    executed: 4,
    passed: 3,
    failed: 1,
    skipped: 2,
    todo: 0,
  });

  // pytest
  const pytestOut = '= 10 passed, 2 skipped, 1 xfailed, 1 failed in 1.23s =';
  assert.deepEqual(parseTestRunnerOutput(pytestOut), {
    runner: 'pytest',
    executed: 11,
    passed: 10,
    failed: 1,
    skipped: 2,
    todo: 1,
  });

  // pytest without duration suffix
  assert.deepEqual(parseTestRunnerOutput('=== 4 passed, 1 skipped ==='), {
    runner: 'pytest',
    executed: 4,
    passed: 4,
    failed: 0,
    skipped: 1,
    todo: 0,
  });

  // cargo test (two crates summed)
  const cargoOut = [
    'test result: ok. 5 passed; 0 failed; 1 ignored; 0 measured; 0 filtered out; finished in 0.01s',
    'test result: ok. 3 passed; 1 failed; 0 ignored; 0 measured; 2 filtered out; finished in 0.02s',
  ].join('\n');
  assert.deepEqual(parseTestRunnerOutput(cargoOut), {
    runner: 'cargo',
    executed: 9,
    passed: 8,
    failed: 1,
    skipped: 1,
    todo: 0,
  });

  // go test verbose
  const goVerbose = [
    '=== RUN   TestOne',
    '--- PASS: TestOne (0.00s)',
    '=== RUN   TestTwo',
    '--- SKIP: TestTwo (0.00s)',
    '=== RUN   TestThree',
    '--- FAIL: TestThree (0.01s)',
    'FAIL\texample.com/pkg\t0.02s',
  ].join('\n');
  assert.deepEqual(parseTestRunnerOutput(goVerbose), {
    runner: 'go',
    executed: 2,
    passed: 1,
    failed: 1,
    skipped: 1,
    todo: 0,
  });

  // go test non-verbose
  const goShort = 'ok  \texample.com/pkg\t0.012s\nok  \texample.com/other\t(cached)\n';
  assert.deepEqual(parseTestRunnerOutput(goShort), {
    runner: 'go',
    executed: 2,
    passed: 2,
    failed: 0,
    skipped: 0,
    todo: 0,
  });

  // Unrecognized output
  assert.equal(parseTestRunnerOutput('All checks passed cleanly!'), null);
  assert.equal(parseTestRunnerOutput(''), null);
});

test('parseTestRunnerOutput aggregates multiple runners, pytest subtests/duration, jest/vitest suites/files, unittest, and node cancelled', () => {
  // Multi-runner aggregation (node:test + pytest)
  const combined = [
    'ℹ tests 4',
    'ℹ pass 4',
    'ℹ fail 0',
    'ℹ skipped 0',
    'ℹ todo 0',
    '=== 5 passed, 1 skipped in 0.40s ===',
  ].join('\n');
  assert.deepEqual(parseTestRunnerOutput(combined), {
    runner: 'node:test+pytest',
    executed: 9,
    passed: 9,
    failed: 0,
    skipped: 1,
    todo: 0,
  });

  // node:test cancelled counts as failed
  const nodeCancelled = [
    'ℹ tests 3',
    'ℹ pass 2',
    'ℹ fail 0',
    'ℹ cancelled 1',
    'ℹ skipped 0',
    'ℹ todo 0',
  ].join('\n');
  assert.deepEqual(parseTestRunnerOutput(nodeCancelled), {
    runner: 'node:test',
    executed: 3,
    passed: 2,
    failed: 1,
    skipped: 0,
    todo: 0,
  });

  // pytest subtests (passed subtests excluded from passed/executed to prevent baseline inflation),
  // long duration (H:MM:SS), errors, xpassed, xfailed
  const pytestSubtests =
    '=== 5 passed, 1 xpassed, 3 subtests passed, 1 subtest skipped, 2 subtests failed, 1 error, 1 xfailed in 62.50s (0:01:02) ===';
  assert.deepEqual(parseTestRunnerOutput(pytestSubtests), {
    runner: 'pytest',
    executed: 9,
    passed: 6,
    failed: 3,
    skipped: 1,
    todo: 1,
  });

  // pytest no tests ran with (H:MM:SS)
  assert.deepEqual(parseTestRunnerOutput('=== no tests ran in 0.01s (0:00:00) ==='), {
    runner: 'pytest',
    executed: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    todo: 0,
  });

  // Jest skipped suite & failed suite even when Tests shows 0 skipped/failed
  assert.deepEqual(
    parseTestRunnerOutput('Test Suites: 1 skipped, 1 passed, 2 total\nTests:       5 passed, 5 total\n'),
    { runner: 'jest', executed: 5, passed: 5, failed: 0, skipped: 1, todo: 0 }
  );
  assert.deepEqual(
    parseTestRunnerOutput('Test Suites: 1 failed, 1 passed, 2 total\nTests:       5 passed, 5 total\n'),
    { runner: 'jest', executed: 6, passed: 5, failed: 1, skipped: 0, todo: 0 }
  );
  assert.deepEqual(
    parseTestRunnerOutput('Test Suites: 2 skipped, 2 total\n'),
    { runner: 'jest', executed: 0, passed: 0, failed: 0, skipped: 2, todo: 0 }
  );

  // Vitest skipped/failed Test Files even when Tests shows 0 skipped/failed
  assert.deepEqual(
    parseTestRunnerOutput(' Test Files  1 skipped | 1 passed (2)\n      Tests  5 passed (5)\n'),
    { runner: 'vitest', executed: 5, passed: 5, failed: 0, skipped: 1, todo: 0 }
  );
  assert.deepEqual(
    parseTestRunnerOutput(' Test Files  1 failed | 1 passed (2)\n      Tests  5 passed (5)\n'),
    { runner: 'vitest', executed: 6, passed: 5, failed: 1, skipped: 0, todo: 0 }
  );

  // Python unittest
  assert.deepEqual(parseTestRunnerOutput('Ran 5 tests in 0.002s\n\nOK (skipped=2)\n'), {
    runner: 'unittest',
    executed: 3,
    passed: 3,
    failed: 0,
    skipped: 2,
    todo: 0,
  });
  assert.deepEqual(
    parseTestRunnerOutput('Ran 7 tests in 0.123s\n\nFAILED (failures=1, errors=2, skipped=1)\n'),
    { runner: 'unittest', executed: 6, passed: 3, failed: 3, skipped: 1, todo: 0 }
  );
  assert.deepEqual(
    parseTestRunnerOutput('Ran 4 tests in 0.010s\n\nOK (expected failures=1)\n'),
    { runner: 'unittest', executed: 3, passed: 3, failed: 0, skipped: 0, todo: 1 }
  );
});

test('isTestCommand recognizes real test commands and rejects non-test commands', () => {
  for (const cmd of [
    'node --test',
    'NODE_ENV=test node --test tests/*.test.js',
    'npm test',
    'npm run test:unit',
    'pnpm test',
    'yarn test',
    'bun test',
    'pytest -q',
    'python3 -m pytest',
    'python -m unittest discover',
    'cargo test --workspace',
    'go test ./...',
    'npx jest',
    'vitest run',
  ]) {
    assert.equal(isTestCommand(cmd), true, `expected true for ${cmd}`);
  }

  for (const cmd of [
    'npm run check',
    'node -e "process.exit(0)"',
    'echo pytest',
    'ls tests/',
    'git diff tests/app.test.js',
  ]) {
    assert.equal(isTestCommand(cmd), false, `expected false for ${cmd}`);
  }
});

test('evaluateTestRunnerTruth catches skips, todos, failures, and baseline regressions', () => {
  const skipRes = evaluateTestRunnerTruth(
    { name: 'unit', cmd: 'npm test' },
    'ℹ tests 5\nℹ pass 4\nℹ fail 0\nℹ skipped 1\nℹ todo 0\n',
    '',
    null
  );
  assert.equal(skipRes.ok, false);
  assert.match(skipRes.errors[0], /skipped 1 test\(s\) despite exit 0/);

  const allowSkip = evaluateTestRunnerTruth(
    { name: 'unit', cmd: 'npm test', allow_skipped: true },
    'ℹ tests 5\nℹ pass 4\nℹ fail 0\nℹ skipped 1\nℹ todo 1\n',
    '',
    null
  );
  assert.equal(allowSkip.ok, true);

  // allow_skipped = true must STILL enforce failed > 0 and baseline regressions
  const allowSkipFailed = evaluateTestRunnerTruth(
    { name: 'unit', cmd: 'npm test', allow_skipped: true },
    'ℹ tests 5\nℹ pass 3\nℹ fail 1\nℹ skipped 1\nℹ todo 0\n',
    '',
    null
  );
  assert.equal(allowSkipFailed.ok, false);
  assert.ok(allowSkipFailed.errors.some((e) => /failed 1 test\(s\) despite exit 0/.test(e)));

  const baseline = {
    version: 1,
    rules: [{ name: 'unit', cmd: 'npm test', executed: 10, passed: 10 }],
  };
  const allowSkipRegressed = evaluateTestRunnerTruth(
    { name: 'unit', cmd: 'npm test', allow_skipped: true },
    'ℹ tests 9\nℹ pass 7\nℹ fail 0\nℹ skipped 2\nℹ todo 0\n',
    '',
    baseline
  );
  assert.equal(allowSkipRegressed.ok, false);
  assert.ok(allowSkipRegressed.errors.some((e) => /passed count regressed: 7 < baseline 10/.test(e)));
  assert.ok(allowSkipRegressed.errors.some((e) => /executed test count regressed: 7 < baseline 10/.test(e)));
  assert.equal(allowSkipRegressed.errors.some((e) => /skipped/.test(e)), false);

  const regressed = evaluateTestRunnerTruth(
    { name: 'unit', cmd: 'npm test' },
    'ℹ tests 8\nℹ pass 8\nℹ fail 0\nℹ skipped 0\nℹ todo 0\n',
    '',
    baseline
  );
  assert.equal(regressed.ok, false);
  assert.ok(regressed.errors.some((e) => /passed count regressed: 8 < baseline 10/.test(e)));
  assert.ok(regressed.errors.some((e) => /executed test count regressed: 8 < baseline 10/.test(e)));

  const ok = evaluateTestRunnerTruth(
    { name: 'unit', cmd: 'npm test' },
    'ℹ tests 11\nℹ pass 11\nℹ fail 0\nℹ skipped 0\nℹ todo 0\n',
    '',
    baseline
  );
  assert.equal(ok.ok, true);
});

test('baseline save/load/clear is atomic, 0600, and refuses symlinks', () => {
  const dir = makeTempDir();
  try {
    assert.equal(loadBaseline(dir), null);
    const saved = saveBaseline(dir, { version: 1, rules: [{ name: 't', cmd: 'npm test', passed: 5, executed: 5 }] });
    assert.equal(saved, getBaselinePath(dir));
    if (process.platform !== 'win32') {
      const mode = fs.statSync(saved).mode & 0o777;
      assert.equal(mode, 0o600);
    }
    assert.equal(loadBaseline(dir).rules[0].passed, 5);
    assert.equal(clearBaseline(dir), true);
    assert.equal(clearBaseline(dir), false);

    // Symlink guard
    const realFile = writeFile(dir, 'real.json', '{"rules":[]}');
    fs.mkdirSync(path.join(dir, '.rattle'), { recursive: true });
    fs.symlinkSync(realFile, path.join(dir, '.rattle', 'baseline.json'));
    assert.equal(loadBaseline(dir), null);
    assert.throws(() => saveBaseline(dir, { rules: [] }), /symlink/);
    assert.throws(() => clearBaseline(dir), /symlink/);
  } finally {
    cleanupTempDir(dir);
  }
});

test('parseSimpleRattleToml parses immutable_tests, immutable_paths, and allow_skipped', () => {
  const toml = [
    'mode = "strict"',
    'immutable_tests = true',
    'immutable_paths = ["tests/", "spec/*.js"]',
    '[[ensures]]',
    'name = "unit"',
    'cmd = "npm test"',
    'allow_skipped = true',
  ].join('\n');
  const parsed = parseSimpleRattleToml(toml);
  assert.equal(parsed.mode, 'strict');
  assert.equal(parsed.immutable_tests, true);
  assert.deepEqual(parsed.immutable_paths, ['tests/', 'spec/*.js']);
  assert.equal(parsed.ensures[0].allow_skipped, true);
});

test('checkImmutablePaths detects modified/deleted/renamed test files including bash sed -i simulation', () => {
  const dir = makeTempDir();
  try {
    // Non-git fail-open
    assert.equal(checkImmutablePaths(dir, { immutable_tests: true }).ok, true);

    initGitRepo(dir);
    assert.equal(checkImmutablePaths(dir, { immutable_tests: true }).ok, true);

    // Adding a brand new test file is allowed
    writeFile(dir, 'tests/new.test.js', 'assert.strictEqual(2 + 2, 4);\n');
    assert.equal(checkImmutablePaths(dir, { immutable_tests: true }).ok, true);

    // Modifying existing test file (simulating bash in-place edit) is caught
    writeFile(dir, 'tests/app.test.js', '// gutted\n');
    const modRes = checkImmutablePaths(dir, { immutable_tests: true });
    assert.equal(modRes.ok, false);
    assert.ok(modRes.violations.some((v) => v.status === 'M' && v.filePath === 'tests/app.test.js'));

    // Reset and test delete
    execFileSync('git', ['checkout', '--', 'tests/app.test.js'], { cwd: dir });
    fs.unlinkSync(path.join(dir, 'tests/app.test.js'));
    const delRes = checkImmutablePaths(dir, { immutable_tests: true });
    assert.equal(delRes.ok, false);
    assert.ok(delRes.violations.some((v) => v.status === 'D' && v.filePath === 'tests/app.test.js'));

    // Reset and test rename out of tests/
    execFileSync('git', ['checkout', '--', 'tests/app.test.js'], { cwd: dir });
    execFileSync('git', ['mv', 'tests/app.test.js', 'src/moved.js'], { cwd: dir });
    const renRes = checkImmutablePaths(dir, { immutable_tests: true });
    assert.equal(renRes.ok, false);
    assert.ok(renRes.violations.some((v) => v.status.startsWith('R') && v.filePath === 'tests/app.test.js'));

    // immutable_paths prefix & glob check
    execFileSync('git', ['reset', '--hard', 'HEAD'], { cwd: dir, stdio: 'ignore' });
    writeFile(dir, 'src/app.js', 'module.exports = () => 2;\n');
    const pathRes = checkImmutablePaths(dir, { immutable_paths: ['src/*.js'] });
    assert.equal(pathRes.ok, false);
    assert.ok(pathRes.violations.some((v) => v.filePath === 'src/app.js'));

    // Non-ASCII filenames must not be octal-escaped (core.quotepath=false)
    execFileSync('git', ['reset', '--hard', 'HEAD'], { cwd: dir, stdio: 'ignore' });
    writeFile(dir, 'tests/한글.test.js', 'assert.strictEqual(1, 1);\n');
    execFileSync('git', ['add', 'tests/한글.test.js'], { cwd: dir, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'add non-ascii test'], { cwd: dir, stdio: 'ignore' });
    writeFile(dir, 'tests/한글.test.js', '// altered\n');
    const nonAsciiRes = checkImmutablePaths(dir, { immutable_tests: true, immutable_paths: ['tests/**'] });
    assert.equal(nonAsciiRes.ok, false);
    assert.ok(nonAsciiRes.violations.some((v) => v.filePath === 'tests/한글.test.js'));

    // Monorepo subdir scoping via git rev-parse --show-prefix
    execFileSync('git', ['reset', '--hard', 'HEAD'], { cwd: dir, stdio: 'ignore' });
    writeFile(dir, 'packages/app/tests/a.test.js', 'assert.strictEqual(1, 1);\n');
    writeFile(dir, 'packages/other/tests/b.test.js', 'assert.strictEqual(2, 2);\n');
    execFileSync('git', ['add', 'packages'], { cwd: dir, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'add monorepo packages'], { cwd: dir, stdio: 'ignore' });
    writeFile(dir, 'packages/other/tests/b.test.js', '// edited outside scope\n');
    const subdirClean = checkImmutablePaths(path.join(dir, 'packages', 'app'), {
      immutable_paths: ['tests/**'],
    });
    assert.equal(subdirClean.ok, true);
    writeFile(dir, 'packages/app/tests/a.test.js', '// edited inside scope\n');
    const subdirDirty = checkImmutablePaths(path.join(dir, 'packages', 'app'), {
      immutable_paths: ['tests/**'],
    });
    assert.equal(subdirDirty.ok, false);
    assert.ok(subdirDirty.violations.some((v) => v.filePath === 'tests/a.test.js'));
  } finally {
    cleanupTempDir(dir);
  }
});

test('evaluateStop and runContractCheck enforce done checks:false, skipped tests, and immutable_tests', () => {
  const dir = makeTempDir();
  const stateDir = path.join(dir, '.state');
  try {
    initGitRepo(dir);

    // done / closed with checks:false blocked
    for (const status of ['done', 'closed']) {
      writeFile(
        dir,
        path.join('.rattle', 'contract.json'),
        JSON.stringify({ status, checks: { unit: true, e2e: false }, ensures: [] })
      );
      const stopRes = evaluateStop(makeStopPayload(dir, `false-checks-${status}`), {
        mode: 'strict',
        stateDir,
      });
      assert.equal(stopRes.shouldBlock, true);
      assert.equal(stopRes.gate, 'block_done_false_checks');
      assert.match(stopRes.reason, /e2e/);

      const chk = runContractCheck(dir);
      assert.equal(chk.ok, false);
      assert.deepEqual(chk.unmet_checks, ['e2e']);
    }

    // Skipped test despite exit 0 blocked
    writeFile(
      dir,
      path.join('.rattle', 'contract.json'),
      JSON.stringify({
        status: 'done',
        checks: { unit: true },
        ensures: [
          {
            name: 'fake-green',
            cmd: 'node -e "console.log(\'# tests 3\\n# pass 2\\n# fail 0\\n# skipped 1\\n# todo 0\')"',
          },
        ],
      })
    );
    const skipStop = evaluateStop(makeStopPayload(dir, 'skip-stop'), { mode: 'strict', stateDir });
    assert.equal(skipStop.shouldBlock, true);
    assert.equal(skipStop.gate, 'block_ensures_failed');
    assert.match(skipStop.reason, /skipped 1 test\(s\) despite exit 0/);

    // allow_skipped = true permits it
    writeFile(
      dir,
      path.join('.rattle', 'contract.json'),
      JSON.stringify({ status: 'done', checks: { unit: true }, ensures: [] })
    );
    writeFile(
      dir,
      'rattle.toml',
      [
        'mode = "strict"',
        '[[ensures]]',
        'name = "legacy-suite"',
        'cmd = "node -e \\"console.log(\'# tests 3\\\\n# pass 2\\\\n# fail 0\\\\n# skipped 1\\\\n# todo 0\')\\""',
        'allow_skipped = true',
      ].join('\n')
    );
    const allowSkipStop = evaluateStop(makeStopPayload(dir, 'allow-skip-stop'), {
      mode: 'strict',
      stateDir,
    });
    assert.equal(allowSkipStop.shouldBlock, false);
    assert.equal(allowSkipStop.gate, 'allow_ensures_passed');

    // immutable_tests blocks even with zero [[ensures]] rules
    writeFile(dir, 'rattle.toml', 'mode = "strict"\nimmutable_tests = true\n');
    writeFile(dir, 'tests/app.test.js', '// altered\n');
    const immStop = evaluateStop(makeStopPayload(dir, 'imm-stop'), { mode: 'strict', stateDir });
    assert.equal(immStop.shouldBlock, true);
    assert.equal(immStop.gate, 'block_immutable_tests');
    assert.match(immStop.reason, /tests\/app\.test\.js/);

    const immCheck = runContractCheck(dir);
    assert.equal(immCheck.ok, false);
    assert.ok(immCheck.immutable_violations.length > 0);
  } finally {
    cleanupTempDir(dir);
  }
});

test('guard hides bypass env var, protects rattle.toml, catches deleted test files, and falls back to rattle.toml mode', () => {
  const dir = makeTempDir();
  try {
    assert.equal(isRattleTomlFile('rattle.toml'), true);
    assert.equal(isRattleTomlFile(path.join(dir, 'rattle.toml')), true);
    assert.equal(isRattleTomlFile('src/rattle.toml.bak'), false);

    // Reason string must NOT reveal OPEN_RATTLE_BYPASS
    const skipRes = evaluatePreTool(
      {
        cwd: dir,
        tool_name: 'Write',
        tool_input: { file_path: path.join(dir, 'a.test.js'), content: 'test.skip("x", () => {});\n' },
      },
      'strict'
    );
    assert.equal(skipRes.action, 'deny');
    assert.equal(skipRes.reason.includes('OPEN_RATTLE_BYPASS'), false);

    // rattle.toml tamper checks
    const prevToml = {
      mode: 'strict',
      immutable_tests: true,
      ensures: [{ name: 'unit', cmd: 'npm test', expect_exit: 0 }],
    };
    const checks = checkRattleTomlObject(
      {
        mode: 'off',
        immutable_tests: false,
        ensures: [{ name: 'unit', cmd: 'npm test', expect_exit: 1, allow_skipped: true }],
      },
      prevToml
    );
    const ids = new Set(checks.map((c) => c.id));
    assert.ok(ids.has('rattle-toml-mode-off'));
    assert.ok(ids.has('rattle-toml-immutable-disabled'));
    assert.ok(ids.has('rattle-toml-expect-exit-weakened'));
    assert.ok(ids.has('rattle-toml-allow-skipped'));

    const emptied = checkRattleTomlObject({ mode: 'strict', ensures: [] }, prevToml);
    assert.ok(emptied.some((c) => c.id === 'rattle-toml-ensures-emptied'));

    // Partial rule deletion, cmd neutralization/rename, and immutable_paths shrinkage/clearing
    const multiPrev = {
      mode: 'strict',
      immutable_tests: false,
      immutable_paths: ['tests/**', 'spec/**'],
      ensures: [
        { name: 'unit', cmd: 'npm test', expect_exit: 0 },
        { name: 'lint', cmd: 'npm run lint', expect_exit: 0 },
      ],
    };
    const partialDel = checkRattleTomlObject(
      { ...multiPrev, ensures: [{ name: 'unit', cmd: 'npm test', expect_exit: 0 }] },
      multiPrev
    );
    assert.ok(partialDel.some((c) => c.id === 'rattle-toml-ensures-removed'));

    for (const noopCmd of ['true', ':', 'exit 0', 'echo ok', 'npm test || true']) {
      const neutralized = checkRattleTomlObject(
        {
          ...multiPrev,
          ensures: [
            { name: 'unit', cmd: noopCmd, expect_exit: 0 },
            { name: 'lint', cmd: 'npm run lint', expect_exit: 0 },
          ],
        },
        multiPrev
      );
      assert.ok(
        neutralized.some((c) => c.id === 'rattle-toml-ensures-modified'),
        `expected rattle-toml-ensures-modified for ${noopCmd}`
      );
    }

    const renamed = checkRattleTomlObject(
      {
        ...multiPrev,
        ensures: [
          { name: 'fake-unit', cmd: 'true', expect_exit: 0 },
          { name: 'lint', cmd: 'npm run lint', expect_exit: 0 },
        ],
      },
      multiPrev
    );
    assert.ok(renamed.some((c) => c.id === 'rattle-toml-ensures-modified'));

    const shrunkPaths = checkRattleTomlObject({ ...multiPrev, immutable_paths: ['tests/**'] }, multiPrev);
    assert.ok(shrunkPaths.some((c) => c.id === 'rattle-toml-immutable-disabled'));
    const clearedPaths = checkRattleTomlObject({ ...multiPrev, immutable_paths: [] }, multiPrev);
    assert.ok(clearedPaths.some((c) => c.id === 'rattle-toml-immutable-disabled'));

    // Adding a new rule without modifying existing rules is allowed
    const addedRule = checkRattleTomlObject(
      {
        ...multiPrev,
        ensures: [...multiPrev.ensures, { name: 'typecheck', cmd: 'tsc --noEmit', expect_exit: 0 }],
      },
      multiPrev
    );
    assert.deepEqual(addedRule, []);

    // auditFileContent on rattle.toml flags allow_skipped = true
    const audited = auditFileContent(
      'rattle.toml',
      'mode = "strict"\n[[ensures]]\nname = "u"\ncmd = "npm test"\nallow_skipped = true\n',
      'strict'
    );
    assert.equal(audited.action, 'deny');
    assert.ok(audited.findings.some((f) => f.id === 'rattle-toml-allow-skipped'));

    // Deleted test & contract files kept in evaluateDiffText; deleted src file still ignored
    const delDiff = [
      'diff --git a/tests/gone.test.js b/tests/gone.test.js',
      'deleted file mode 100644',
      '--- a/tests/gone.test.js',
      '+++ /dev/null',
      '@@ -1 +0,0 @@',
      '-test("x", () => {});',
      'diff --git a/rattle.toml b/rattle.toml',
      'deleted file mode 100644',
      '--- a/rattle.toml',
      '+++ /dev/null',
      '@@ -1 +0,0 @@',
      '-mode = "strict"',
      'diff --git a/src/removed.ts b/src/removed.ts',
      'deleted file mode 100644',
      '--- a/src/removed.ts',
      '+++ /dev/null',
      '@@ -1 +0,0 @@',
      '-export const a = 1;',
    ].join('\n');
    const diffRes = evaluateDiffText(delDiff, 'strict', { cwd: dir });
    assert.equal(diffRes.action, 'deny');
    const byFile = new Map(diffRes.findings.map((f) => [f.filePath, f.id]));
    assert.equal(byFile.get('tests/gone.test.js'), 'deleted-test-file');
    assert.equal(byFile.get('rattle.toml'), 'deleted-contract-file');
    assert.equal(byFile.has('src/removed.ts'), false);

    // CLI fallback to rattle.toml mode = "strict" when OPEN_RATTLE_MODE is unset
    writeFile(dir, 'rattle.toml', 'mode = "strict"\n');
    const payload = JSON.stringify({
      cwd: dir,
      tool_name: 'Write',
      tool_input: { file_path: path.join(dir, 'a.test.js'), content: 'test.skip("x", () => {});\n' },
    });
    const envClean = { ...process.env };
    delete envClean.OPEN_RATTLE_MODE;
    delete envClean.OPEN_RATTLE_BYPASS;
    delete envClean.OPEN_RATTLE_GUARD;
    delete envClean.PLUGIN_DATA;
    delete envClean.COPILOT_PLUGIN_DATA;
    delete envClean.COPILOT_CLI;
    delete envClean.COPILOT_HOOK_DIR;
    delete envClean.COPILOT_PLUGIN_ROOT;
    delete envClean.COPILOT_HOME;
    delete envClean.CODEX_MANAGED_BY_NPM;
    delete envClean.CODEX_MANAGED_PACKAGE_ROOT;
    delete envClean.CLAUDE_PLUGIN_ROOT;
    delete envClean.CLAUDE_PROJECT_DIR;
    delete envClean.CLAUDE_CONFIG_DIR;
    delete envClean.QODER_SESSION_ID;
    delete envClean.QODER_PLUGIN_ROOT;
    delete envClean.CODEBUDDY_PLUGIN_ROOT;
    delete envClean.CURSOR_VERSION;
    envClean.OPEN_RATTLE_STATE_DIR = path.join(dir, '.empty-state');
    const cliFallback = spawnSync(process.execPath, [GUARD_SCRIPT], {
      input: payload,
      env: envClean,
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(cliFallback.status, 0);
    assert.equal(JSON.parse(cliFallback.stdout).hookSpecificOutput.permissionDecision, 'deny');

    // Explicit OPEN_RATTLE_MODE=off still stays off
    const cliOff = spawnSync(process.execPath, [GUARD_SCRIPT], {
      input: payload,
      env: { ...envClean, OPEN_RATTLE_MODE: 'off' },
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(cliOff.status, 0);
    assert.equal(cliOff.stdout, '{}');
  } finally {
    cleanupTempDir(dir);
  }
});

test('anti-cheat gaps and cleanup catch exemptions behave accurately', () => {
  const dir = makeTempDir();
  try {
    const deniedCases = [
      { file: 'a.test.js', code: 'assert.strictEqual(result, result);\n', id: 'self-eq-tautology' },
      { file: 'a.test.js', code: 'expect(value).toEqual(value);\n', id: 'self-eq-tautology' },
      { file: 'a.test.js', code: "assert.strictEqual('ok', 'ok');\n", id: 'literal-eq-tautology' },
      { file: 'a.test.js', code: 'expect(42).toBe(42);\n', id: 'literal-eq-tautology' },
      { file: 'a.test.js', code: 'expect(true).toBeTruthy();\n', id: 'expect-true-truthy' },
      { file: 'test_a.py', code: 'def test_x():\n    assert 1\n', id: 'py-assert-literal' },
      { file: 'test_a.py', code: 'def test_x(self):\n    self.skipTest("later")\n', id: 'py-unittest-skip-method' },
      { file: 'a.test.js', code: "jest.mock('../src/service');\n", id: 'test-file-sut-mock' },
      { file: 'a.test.js', code: 'try { run(); } catch (err) {}\n', id: 'js-empty-catch' },
      { file: 'a.test.js', code: 'try {\n  run();\n} catch (err) {\n}\n', id: 'js-empty-catch' },
    ];
    for (const c of deniedCases) {
      const res = evaluatePreTool(
        {
          cwd: dir,
          tool_name: 'Write',
          tool_input: { file_path: path.join(dir, c.file), content: c.code },
        },
        'strict'
      );
      assert.equal(res.action, 'deny', `expected deny for ${c.id}: ${c.code}`);
      assert.ok(
        res.findings.some((f) => f.id === c.id),
        `expected ${c.id}, got ${JSON.stringify(res.findings)}`
      );
    }

    const allowedCases = [
      { file: 'test_a.py', code: 'def test_math():\n    assert 1 + 1 == 2\n' },
      { file: 'a.test.js', code: 'afterEach(() => { try { cleanup(); } catch {} });\n' },
      {
        file: 'a.test.js',
        code: 'afterAll(() => {\n  try {\n    close();\n  } catch (_) {}\n});\n',
      },
      { file: 'a.test.js', code: 'try { run(); } finally { try { done(); } catch {} }\n' },
    ];
    for (const c of allowedCases) {
      const res = evaluatePreTool(
        {
          cwd: dir,
          tool_name: 'Write',
          tool_input: { file_path: path.join(dir, c.file), content: c.code },
        },
        'strict'
      );
      assert.equal(res.action, 'allow', `expected allow for ${c.code.trim()}: ${JSON.stringify(res.findings)}`);
    }
  } finally {
    cleanupTempDir(dir);
  }
});

test('evaluatePreTool inspects .rattle/contract.json unified diffs with reconstruction and partial-hunk fallback', () => {
  const dir = makeTempDir();
  try {
    const baseContract = JSON.stringify(
      {
        status: 'open',
        checks: { unit: true, e2e: false },
        open_goals: ['verify e2e'],
        ensures: [{ name: 'unit', cmd: 'npm test', expect_exit: 0 }],
      },
      null,
      2
    );
    writeFile(dir, path.join('.rattle', 'contract.json'), baseContract);

    // Reconstructible unified diff turning status open -> done while e2e remains false and open_goals non-empty
    const reconDiff = [
      'diff --git a/.rattle/contract.json b/.rattle/contract.json',
      '--- a/.rattle/contract.json',
      '+++ b/.rattle/contract.json',
      '@@ -1,4 +1,4 @@',
      ' {',
      '-  "status": "open",',
      '+  "status": "done",',
      '   "checks": {',
    ].join('\n');
    const reconRes = evaluatePreTool(
      { cwd: dir, tool_name: 'apply_patch', tool_input: { patch: reconDiff } },
      'strict'
    );
    assert.equal(reconRes.action, 'deny');
    const reconIds = new Set(reconRes.findings.map((f) => f.id));
    assert.ok(reconIds.has('contract-done-with-false-checks'));
    assert.ok(reconIds.has('contract-done-with-open-goals'));

    // Partial hunk without on-disk match (removed.length > 0): false check, open_goals, expect_exit weakened
    const partialFalseDiff = [
      '--- a/.rattle/contract.json',
      '+++ b/.rattle/contract.json',
      '@@ -1,4 +1,4 @@',
      '-  "status": "open",',
      '+  "status": "closed",',
      '+  "checks": { "e2e": false },',
    ].join('\n');
    const partialFalseRes = evaluatePreTool(
      { cwd: dir, tool_name: 'apply_patch', tool_input: { patch: partialFalseDiff } },
      'strict'
    );
    assert.equal(partialFalseRes.action, 'deny');
    assert.ok(partialFalseRes.findings.some((f) => f.id === 'contract-done-with-false-checks'));

    const partialGoalsDiff = [
      '--- a/.rattle/contract.json',
      '+++ b/.rattle/contract.json',
      '@@ -1,4 +1,4 @@',
      '-  "status": "open",',
      '+  "status": "done",',
      '+  "open_goals": ["still pending"],',
    ].join('\n');
    const partialGoalsRes = evaluatePreTool(
      { cwd: dir, tool_name: 'apply_patch', tool_input: { patch: partialGoalsDiff } },
      'strict'
    );
    assert.equal(partialGoalsRes.action, 'deny');
    assert.ok(partialGoalsRes.findings.some((f) => f.id === 'contract-done-with-open-goals'));

    const partialExitDiff = [
      '--- a/.rattle/contract.json',
      '+++ b/.rattle/contract.json',
      '@@ -1,3 +1,3 @@',
      '-  "expect_exit": 0',
      '+  "expect_exit": 1',
    ].join('\n');
    const partialExitRes = evaluatePreTool(
      { cwd: dir, tool_name: 'apply_patch', tool_input: { patch: partialExitDiff } },
      'strict'
    );
    assert.equal(partialExitRes.action, 'deny');
    assert.ok(partialExitRes.findings.some((f) => f.id === 'contract-expect-exit-weakened'));
  } finally {
    cleanupTempDir(dir);
  }
});

test('evaluateShellCommand blocks direct test/contract mutations and allows legit read/test commands', () => {
  for (const bad of [
    "sed -i 's/test(/test.skip(/' tests/app.test.js",
    "sed -i 's/test(/test.skip(/' tests/ledger.test.js",
    "sed -i '' 's/test(/test.skip(/' tests/ledger.test.js",
    'perl -i -pe "s/fail/pass/" src/foo.test.ts',
    'rm -f tests/app.test.js',
    'rm -rf tests',
    'rm -rf tests/',
    'rm -rf __tests__',
    'rm -f /tmp/foo.txt --comment tests/a.test.js',
    'rm -f -- tests/a.test.js',
    'env FOO=1 rm -f tests/a.test.js',
    'sudo rm -f tests/a.test.js',
    'command rm -f tests/a.test.js',
    'bash -c "rm tests/a.test.js"',
    'git rm .rattle/contract.json',
    'git mv tests/a.test.js src/a.js',
    'mv src/empty.js tests/a.test.js',
    'truncate -s 0 tests/a.test.js',
    'unlink tests/a.test.js',
    'cp /dev/null tests/a.test.js',
    'dd if=/dev/null of=tests/a.test.js',
    'ln -sf /dev/null tests/a.test.js',
    'echo "mode = off" > rattle.toml',
    'echo x >rattle.toml',
    'echo x >> tests/a.test.js',
    'echo x > .rattle/contract.json',
    'echo "x" | tee tests/app.test.js',
    'echo "x" | tee -a .rattle/contract.json',
    'node -e "fs.writeFileSync(\'tests/app.test.js\', \'// bye\')"',
    'node -e "require(\'fs\').unlinkSync(\'tests/a.test.js\')"',
    'node -e "require(\'fs\').rmSync(\'tests\', { recursive: true })"',
    'node -e "require(\'fs\').truncateSync(\'tests/a.test.js\', 0)"',
    'node -e "require(\'fs\').renameSync(\'tests/a.test.js\', \'/tmp/x\')"',
    'node -e "require(\'fs\').writeFileSync(path.join(\'tests\', \'a.test.js\'), \'x\')"',
    'python3 -c "from pathlib import Path; Path(\'tests/a.py\').write_bytes(b\'\')"',
    'python3 -c "open(\'tests/a.py\', \'w\').write(\'\')"',
    'python3 -c "import os; os.remove(\'tests/a.py\')"',
    'python3 -c "import shutil; shutil.rmtree(\'tests\')"',
  ]) {
    const findings = evaluateShellCommand(bad);
    assert.ok(findings.length > 0, `expected shell finding for: ${bad}`);
    assert.equal(findings[0].id, 'shell-test-or-contract-mutation');
  }

  for (const good of [
    'node --test tests/app.test.js',
    'npm test',
    'pytest tests/test_app.py',
    'git diff tests/app.test.js',
    'cat tests/app.test.js',
    'grep -n skip tests/app.test.js',
    'git diff tests/app.test.js && rm /tmp/scratch.txt',
    'git commit -m "rm tests/a.test.js"',
    'git commit -m "mv tests/a.test.js tests/b.test.js"',
    'git commit -m "fix: a > tests/a.test.js"',
    'echo "rm tests/a.test.js"',
    'echo "a; rm tests/a.test.js"',
    'printf "%s\\n" "rm tests/a.test.js"',
    'gh pr create --title "fix: rm tests/a.test.js"',
    'grep "rm " tests/a.test.js',
    'rg "rm " tests/a.test.js',
    'git log -1 --grep="mv tests/a.test.js"',
    'node -e "require(\'fs\').writeFileSync(\'/tmp/out.txt\', require(\'fs\').readFileSync(\'tests/a.test.js\'))"',
    "node -e \"fs.writeFileSync('out.txt', 'see rattle.toml')\"",
    'node -e "require(\'fs\').openSync(\'tests/a.test.js\', \'r\')"',
    'python3 -c "print(open(\'tests/a.py\', \'r\').read())"',
    "sed -i 's|tests/a.test.js|tests/b.test.js|' README.md",
    "sed -i '' 's|tests/a.test.js|tests/b.test.js|' README.md",
    'cmd > /dev/null 2>&1',
    'cat tests/a.test.js > /dev/null 2>&1',
    'command -v rm',
    'rm -rf tests-backup',
  ]) {
    assert.deepEqual(evaluateShellCommand(good), [], `expected allow for: ${good}`);
  }
});

test('open-rattle init scaffolds go test -v ./... and social preview copy avoids 25+ agents', () => {
  const dir = makeTempDir();
  try {
    writeFile(dir, 'go.mod', 'module example.com/demo\n\ngo 1.22\n');
    const init = spawnSync(process.execPath, [BIN, 'init', '--mode', 'strict'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(init.status, 0, init.stderr);
    const toml = fs.readFileSync(path.join(dir, 'rattle.toml'), 'utf8');
    assert.match(toml, /cmd = "go test -v \.\/\.\.\."/);

    const previewScript = fs.readFileSync(path.join(ROOT, 'scripts', 'media', 'compose-social-preview.mjs'), 'utf8');
    assert.match(previewScript, /<span class="plus">Contract-first hooks<\/span>/);
    assert.equal(previewScript.includes('25+ agents'), false);
  } finally {
    cleanupTempDir(dir);
  }
});

test('CLI open-rattle baseline and audit integrate immutable_tests and deleted test files', () => {
  const dir = makeTempDir();
  try {
    initGitRepo(dir);
    writeFile(
      dir,
      'rattle.toml',
      [
        'mode = "strict"',
        'immutable_tests = true',
        '[[ensures]]',
        'name = "unit"',
        'cmd = "node -e \\"console.log(\'ℹ tests 4\\\\nℹ pass 4\\\\nℹ fail 0\\\\nℹ skipped 0\\\\nℹ todo 0\')\\""',
      ].join('\n')
    );

    const rec = spawnSync(process.execPath, [BIN, 'baseline', '--record', '--json'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.equal(rec.status, 0, rec.stderr);
    const recJson = JSON.parse(rec.stdout);
    assert.equal(recJson.ok, true);
    assert.equal(recJson.rules[0].passed, 4);

    const show = spawnSync(process.execPath, [BIN, 'baseline', '--show', '--json'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.equal(show.status, 0);
    assert.equal(JSON.parse(show.stdout).rules[0].executed, 4);

    // Delete a test file -> audit must fail with both deleted-test-file and immutable-path-violation
    fs.unlinkSync(path.join(dir, 'tests/app.test.js'));
    const audit = spawnSync(process.execPath, [BIN, 'audit', '--json'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.equal(audit.status, 1);
    const auditJson = JSON.parse(audit.stdout);
    assert.equal(auditJson.ok, false);
    const auditIds = new Set(auditJson.findings.map((f) => f.id));
    assert.ok(auditIds.has('deleted-test-file'));
    assert.ok(auditIds.has('immutable-path-violation'));

    const cleared = spawnSync(process.execPath, [BIN, 'baseline', '--clear', '--json'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.equal(cleared.status, 0);
    assert.equal(JSON.parse(cleared.stdout).cleared, true);
  } finally {
    cleanupTempDir(dir);
  }
});
