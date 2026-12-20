'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const ENSURES_SCRIPT = path.join(ROOT, 'hooks', 'rattle-ensures.js');
const { parseSimpleRattleToml, runEnsuresRules, runContractCheck, evaluateStop } = require(ENSURES_SCRIPT);

function makeTempDir(prefix = 'open-rattle-ensures-') {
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

function baseStopPayload(cwd, overrides = {}) {
  return {
    cwd,
    session_id: 'ensures-test',
    termination_reason: 'NO_TOOL_CALL',
    fully_idle: true,
    last_assistant_message: 'done',
    last_user_input: 'finish task',
    ...overrides,
  };
}

test('parseSimpleRattleToml parses mode, circuit_breaker, multiple ensures, comments, quoted hashes, and types', () => {
  const toml = [
    '# header comment',
    'mode = "strict" # inline comment',
    '',
    '[circuit_breaker]',
    'max_consecutive_blocks = 5 # custom',
    'total_ensures_budget_secs = 42',
    '',
    '[[ensures]]',
    'name = "unit #1"',
    'cmd = "node -e \\"console.log(\'#ok\')\\""',
    'expect_exit = 0',
    'expect_stdout_contains = "#ok"',
    'timeout_secs = 7',
    '',
    '[[ensures]]',
    "name = 'exact #2'",
    "cmd = 'node -e \"console.log(123)\"'",
    'expect_stdout_eq = "123"',
    'flag = true',
    'other = false',
  ].join('\n');

  const parsed = parseSimpleRattleToml(toml);
  assert.equal(parsed.mode, 'strict');
  assert.deepEqual(parsed.circuit_breaker, {
    max_consecutive_blocks: 5,
    total_ensures_budget_secs: 42,
  });
  assert.equal(parsed.ensures.length, 2);
  assert.equal(parsed.ensures[0].name, 'unit #1');
  assert.equal(parsed.ensures[0].expect_exit, 0);
  assert.equal(parsed.ensures[0].expect_stdout_contains, '#ok');
  assert.equal(parsed.ensures[0].timeout_secs, 7);
  assert.equal(parsed.ensures[1].name, 'exact #2');
  assert.equal(parsed.ensures[1].expect_stdout_eq, '123');
});

test('allows when no contract or rattle.toml exists', () => {
  const dir = makeTempDir();
  try {
    const res = evaluateStop(baseStopPayload(dir), { mode: 'strict', stateDir: path.join(dir, '.state') });
    assert.equal(res.shouldBlock, false);
    assert.equal(res.gate, 'allow_no_contract');
  } finally {
    cleanupTempDir(dir);
  }
});

test('blocks open contract listing unmet checks and exempts blocked/deferred', () => {
  const dir = makeTempDir();
  try {
    const stateDir = path.join(dir, '.state');
    writeFile(
      dir,
      path.join('.rattle', 'contract.json'),
      JSON.stringify({ status: 'open', checks: { alpha: true, beta: false, gamma: false }, ensures: [] })
    );
    const openRes = evaluateStop(baseStopPayload(dir, { session_id: 's-open' }), { mode: 'full', stateDir });
    assert.equal(openRes.shouldBlock, true);
    assert.equal(openRes.gate, 'block_contract_open');
    assert.match(openRes.reason, /beta/);
    assert.match(openRes.reason, /gamma/);
    assert.equal(openRes.reason.includes('alpha'), false);

    for (const status of ['blocked', 'deferred']) {
      writeFile(
        dir,
        path.join('.rattle', 'contract.json'),
        JSON.stringify({
          status,
          ensures: [{ name: 'fail', cmd: 'node -e "process.exit(1)"' }],
        })
      );
      const res = evaluateStop(baseStopPayload(dir, { session_id: `s-${status}` }), { mode: 'strict', stateDir });
      assert.equal(res.shouldBlock, false);
      assert.equal(res.gate, 'allow_contract_blocked');
    }
  } finally {
    cleanupTempDir(dir);
  }
});

test('done and closed contracts still run ensures rules and surface stderr detail on failure', () => {
  const dir = makeTempDir();
  try {
    const stateDir = path.join(dir, '.state');

    writeFile(
      dir,
      path.join('.rattle', 'contract.json'),
      JSON.stringify({
        status: 'done',
        ensures: [{ name: 'ok-check', cmd: 'node -e "process.exit(0)"' }],
      })
    );
    const passRes = evaluateStop(baseStopPayload(dir, { session_id: 's-pass' }), { mode: 'strict', stateDir });
    assert.equal(passRes.shouldBlock, false);
    assert.equal(passRes.gate, 'allow_ensures_passed');

    for (const status of ['done', 'closed']) {
      writeFile(
        dir,
        path.join('.rattle', 'contract.json'),
        JSON.stringify({
          status,
          ensures: [
            { name: 'boom', cmd: 'node -e "console.error(\'boom detail\'); process.exit(1)"' },
          ],
        })
      );
      const failRes = evaluateStop(baseStopPayload(dir, { session_id: `s-fail-${status}` }), {
        mode: 'strict',
        stateDir,
      });
      assert.equal(failRes.shouldBlock, true);
      assert.equal(failRes.gate, 'block_ensures_failed');
      assert.match(failRes.reason, /boom detail/);
    }
  } finally {
    cleanupTempDir(dir);
  }
});

test('verifies expect_stdout_contains and expect_stdout_eq assertions', () => {
  const dir = makeTempDir();
  try {
    const stateDir = path.join(dir, '.state');
    writeFile(
      dir,
      path.join('.rattle', 'contract.json'),
      JSON.stringify({
        status: 'done',
        ensures: [
          {
            name: 'contains-pass',
            cmd: 'node -e "console.log(\'hello world\')"',
            expect_stdout_contains: 'world',
          },
          {
            name: 'eq-pass',
            cmd: 'node -e "console.log(\'exact\')"',
            expect_stdout_eq: 'exact',
          },
        ],
      })
    );
    const okRes = evaluateStop(baseStopPayload(dir, { session_id: 's-out-ok' }), { mode: 'strict', stateDir });
    assert.equal(okRes.shouldBlock, false);
    assert.equal(okRes.gate, 'allow_ensures_passed');

    writeFile(
      dir,
      path.join('.rattle', 'contract.json'),
      JSON.stringify({
        status: 'done',
        ensures: [
          {
            name: 'contains-fail',
            cmd: 'node -e "console.log(\'hello\')"',
            expect_stdout_contains: 'missing-token',
          },
          {
            name: 'eq-fail',
            cmd: 'node -e "console.log(\'actual\')"',
            expect_stdout_eq: 'expected',
          },
        ],
      })
    );
    const failRes = evaluateStop(baseStopPayload(dir, { session_id: 's-out-fail' }), { mode: 'strict', stateDir });
    assert.equal(failRes.shouldBlock, true);
    assert.equal(failRes.gate, 'block_ensures_failed');
    assert.match(failRes.reason, /missing-token/);
    assert.match(failRes.reason, /!= expected/);
  } finally {
    cleanupTempDir(dir);
  }
});

test('enforces per-rule timeout and total budget', () => {
  const dir = makeTempDir();
  try {
    const stateDir = path.join(dir, '.state');
    writeFile(
      dir,
      'rattle.toml',
      [
        'mode = "strict"',
        '[circuit_breaker]',
        'max_consecutive_blocks = 3',
        'total_ensures_budget_secs = 1',
        '[[ensures]]',
        'name = "slow-1"',
        `cwd = "${os.tmpdir().replace(/\\/g, '/')}"`,
        'cmd = "node -e \\"setTimeout(()=>{}, 1500)\\""',
        'timeout_secs = 1',
        '[[ensures]]',
        'name = "after-budget"',
        'cmd = "node -e \\"process.exit(0)\\""',
        'timeout_secs = 1',
      ].join('\n')
    );

    const res = evaluateStop(baseStopPayload(dir, { session_id: 's-timeout' }), { mode: 'strict', stateDir });
    assert.equal(res.shouldBlock, true);
    assert.equal(res.gate, 'block_ensures_failed');
    assert.equal(res.results.length, 2);
    assert.equal(res.results[0].ok, false);
    assert.match(res.results[0].error, /timed out/i);
    assert.equal(res.results[1].ok, false);
    assert.match(res.results[1].error, /budget/i);
    for (const item of res.results) {
      assert.equal(Number.isInteger(item.duration_ms), true, `expected integer duration_ms for ${item.name}`);
      assert.ok(item.duration_ms >= 0, `expected non-negative duration_ms for ${item.name}`);
    }
  } finally {
    cleanupTempDir(dir);
  }
});

test('runEnsuresRules attaches non-negative integer duration_ms to passing, failing, and budget-exceeded items', () => {
  const dir = makeTempDir();
  try {
    const run = runEnsuresRules(
      [
        { name: 'ok', cmd: 'node -e "process.exit(0)"', timeout_secs: 5 },
        { name: 'fail', cmd: 'node -e "process.exit(1)"', timeout_secs: 5 },
      ],
      os.tmpdir(),
      10
    );
    assert.equal(run.passed, 1);
    assert.equal(run.failed, 1);
    assert.equal(run.results.length, 2);
    for (const item of run.results) {
      assert.equal(Number.isInteger(item.duration_ms), true);
      assert.ok(item.duration_ms >= 0);
    }
  } finally {
    cleanupTempDir(dir);
  }
});

test('evaluateStop blocks done and closed contracts with non-empty open_goals and honors circuit breaker', () => {
  const dir = makeTempDir();
  try {
    const stateDir = path.join(dir, '.state');
    for (const status of ['done', 'closed']) {
      writeFile(
        dir,
        path.join('.rattle', 'contract.json'),
        JSON.stringify({
          status,
          checks: { unit: true },
          open_goals: ['verify concurrency', 'check empty input'],
          ensures: [],
        })
      );
      const res = evaluateStop(
        baseStopPayload(dir, { session_id: `og-${status}`, last_assistant_message: 'msg-1' }),
        { mode: 'strict', stateDir }
      );
      assert.equal(res.shouldBlock, true, `expected block for ${status}`);
      assert.equal(res.gate, 'block_open_goals');
      assert.match(res.reason, /verify concurrency/);
      assert.match(res.reason, /check empty input/);
    }

    // Circuit breaker trips after 3 distinct blocks
    for (let i = 1; i <= 3; i += 1) {
      const r = evaluateStop(
        baseStopPayload(dir, { session_id: 'og-cb', last_assistant_message: `try ${i}`, last_user_input: 'u1' }),
        { mode: 'strict', stateDir }
      );
      assert.equal(r.shouldBlock, true);
      assert.equal(r.gate, 'block_open_goals');
    }
    const escaped = evaluateStop(
      baseStopPayload(dir, { session_id: 'og-cb', last_assistant_message: 'try 4', last_user_input: 'u1' }),
      { mode: 'strict', stateDir }
    );
    assert.equal(escaped.shouldBlock, false);
    assert.equal(escaped.gate, 'allow_circuit_breaker');
  } finally {
    cleanupTempDir(dir);
  }
});

test('runContractCheck reports no-contract, passing, open, done with open_goals, and blocked accurately', () => {
  const dir = makeTempDir();
  try {
    const none = runContractCheck(dir);
    assert.equal(none.hasContract, false);
    assert.equal(none.ok, true);
    assert.deepEqual(none.open_goals, []);

    writeFile(
      dir,
      path.join('.rattle', 'contract.json'),
      JSON.stringify({
        status: 'done',
        checks: { unit: true },
        open_goals: [],
        ensures: [{ name: 'pass', cmd: 'node -e "process.exit(0)"' }],
      })
    );
    const passing = runContractCheck(dir);
    assert.equal(passing.hasContract, true);
    assert.equal(passing.ok, true);
    assert.equal(passing.passed, 1);
    assert.equal(passing.failed, 0);
    assert.deepEqual(passing.open_goals, []);

    writeFile(
      dir,
      path.join('.rattle', 'contract.json'),
      JSON.stringify({
        status: 'open',
        checks: { unit: false },
        open_goals: ['goal-a'],
        ensures: [],
      })
    );
    const open = runContractCheck(dir);
    assert.equal(open.ok, false);
    assert.equal(open.contract_status, 'open');
    assert.deepEqual(open.unmet_checks, ['unit']);
    assert.deepEqual(open.open_goals, ['goal-a']);

    writeFile(
      dir,
      path.join('.rattle', 'contract.json'),
      JSON.stringify({
        status: 'done',
        checks: { unit: true },
        open_goals: ['goal-b'],
        ensures: [],
      })
    );
    const doneWithGoals = runContractCheck(dir);
    assert.equal(doneWithGoals.ok, false);
    assert.equal(doneWithGoals.contract_status, 'done');
    assert.deepEqual(doneWithGoals.open_goals, ['goal-b']);

    writeFile(
      dir,
      path.join('.rattle', 'contract.json'),
      JSON.stringify({
        status: 'blocked',
        open_goals: ['waiting-on-external'],
        ensures: [{ name: 'fail', cmd: 'node -e "process.exit(1)"' }],
      })
    );
    const blocked = runContractCheck(dir);
    assert.equal(blocked.ok, true);
    assert.equal(blocked.contract_status, 'blocked');
    assert.deepEqual(blocked.open_goals, []);
  } finally {
    cleanupTempDir(dir);
  }
});

test('allows on non-normal termination_reason, background_tasks, or fully_idle false', () => {
  const dir = makeTempDir();
  try {
    const stateDir = path.join(dir, '.state');
    writeFile(
      dir,
      path.join('.rattle', 'contract.json'),
      JSON.stringify({ status: 'open', checks: { a: false }, ensures: [] })
    );

    const termRes = evaluateStop(
      baseStopPayload(dir, { termination_reason: 'MAX_TOKENS', session_id: 's-term' }),
      { mode: 'strict', stateDir }
    );
    assert.equal(termRes.shouldBlock, false);
    assert.equal(termRes.gate, 'allow_termination_reason');

    const bgRes = evaluateStop(
      baseStopPayload(dir, { background_tasks: ['task-1'], session_id: 's-bg' }),
      { mode: 'strict', stateDir }
    );
    assert.equal(bgRes.shouldBlock, false);
    assert.equal(bgRes.gate, 'allow_background_tasks');

    const idleRes = evaluateStop(
      baseStopPayload(dir, { fully_idle: false, session_id: 's-idle' }),
      { mode: 'strict', stateDir }
    );
    assert.equal(idleRes.shouldBlock, false);
    assert.equal(idleRes.gate, 'allow_background_tasks');
  } finally {
    cleanupTempDir(dir);
  }
});

test('circuit breaker trips after 3 blocks, duplicate hash escapes on repeat, and new user turn resets', () => {
  const dir = makeTempDir();
  try {
    const stateDir = path.join(dir, '.state');
    writeFile(
      dir,
      path.join('.rattle', 'contract.json'),
      JSON.stringify({ status: 'open', checks: { done: false }, ensures: [] })
    );

    // 3 consecutive distinct blocks, 4th escapes
    for (let i = 1; i <= 3; i += 1) {
      const r = evaluateStop(
        baseStopPayload(dir, {
          session_id: 'cb-distinct',
          last_assistant_message: `attempt ${i}`,
          last_user_input: 'turn 1',
        }),
        { mode: 'strict', stateDir }
      );
      assert.equal(r.shouldBlock, true, `attempt ${i} should block`);
      assert.equal(r.gate, 'block_contract_open');
    }
    const escaped = evaluateStop(
      baseStopPayload(dir, {
        session_id: 'cb-distinct',
        last_assistant_message: 'attempt 4',
        last_user_input: 'turn 1',
      }),
      { mode: 'strict', stateDir }
    );
    assert.equal(escaped.shouldBlock, false);
    assert.equal(escaped.gate, 'allow_circuit_breaker');

    // Genuine new user turn resets counter strictly
    const reset = evaluateStop(
      baseStopPayload(dir, {
        session_id: 'cb-distinct',
        last_assistant_message: 'turn 2 attempt 1',
        last_user_input: 'turn 2',
      }),
      { mode: 'strict', stateDir }
    );
    assert.equal(reset.shouldBlock, true);
    assert.equal(reset.gate, 'block_contract_open');

    // Duplicate message SHA-256 escapes on 2nd repeat
    const dup1 = evaluateStop(
      baseStopPayload(dir, {
        session_id: 'cb-dup',
        last_assistant_message: 'identical reply',
        last_user_input: 'turn 1',
      }),
      { mode: 'strict', stateDir }
    );
    assert.equal(dup1.shouldBlock, true);
    assert.equal(dup1.gate, 'block_contract_open');

    const dup2 = evaluateStop(
      baseStopPayload(dir, {
        session_id: 'cb-dup',
        last_assistant_message: 'identical reply',
        last_user_input: 'turn 1',
      }),
      { mode: 'strict', stateDir }
    );
    assert.equal(dup2.shouldBlock, false);
    assert.equal(dup2.gate, 'allow_duplicate_hash');
  } finally {
    cleanupTempDir(dir);
  }
});

test('OPEN_RATTLE_BYPASS=1 and OPEN_RATTLE_ENSURES=0 bypass stop checks', () => {
  const dir = makeTempDir();
  try {
    const stateDir = path.join(dir, '.state');
    writeFile(
      dir,
      path.join('.rattle', 'contract.json'),
      JSON.stringify({ status: 'open', checks: { a: false }, ensures: [] })
    );
    withEnv({ OPEN_RATTLE_BYPASS: '1', OPEN_RATTLE_ENSURES: undefined }, () => {
      const r = evaluateStop(baseStopPayload(dir, { session_id: 'b1' }), { mode: 'strict', stateDir });
      assert.equal(r.shouldBlock, false);
      assert.equal(r.gate, 'allow_bypass');
    });
    withEnv({ OPEN_RATTLE_BYPASS: undefined, OPEN_RATTLE_ENSURES: '0' }, () => {
      const r = evaluateStop(baseStopPayload(dir, { session_id: 'b2' }), { mode: 'strict', stateDir });
      assert.equal(r.shouldBlock, false);
      assert.equal(r.gate, 'allow_bypass');
    });
  } finally {
    cleanupTempDir(dir);
  }
});

test('CLI fails open on empty and malformed stdin', () => {
  for (const input of ['', '{bad-json']) {
    const res = spawnSync(process.execPath, [ENSURES_SCRIPT], {
      input,
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(res.status, 0);
    assert.equal(res.stdout, '{}');
  }
});
