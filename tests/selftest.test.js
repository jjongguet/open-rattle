'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'cli', 'open-rattle.js');
const { SCENARIOS, runSelftest, formatSelftestTable } = require(path.join(ROOT, 'hooks', 'rattle-selftest.js'));

test('runSelftest passes all 40 built-in scenarios within latency budget', () => {
  const report = runSelftest();
  assert.equal(report.passed, true);
  assert.equal(report.total, 40);
  assert.equal(report.okCount, 40);
  assert.equal(report.results.length, 40);
  assert.equal(Number.isInteger(report.duration_ms), true);
  assert.ok(report.duration_ms >= 0);
  // Stop scenarios spawn node subprocesses via shell: true;
  // allow generous headroom on Windows cmd.exe and busy CI runners.
  const budgetMs = process.platform === 'win32' ? 2500 : 1000;
  assert.ok(
    report.duration_ms < budgetMs,
    `selftest took ${report.duration_ms}ms (budget < ${budgetMs}ms)`
  );

  const names = new Set(report.results.map((item) => item.name));
  for (const expectedNew of [
    'apply-patch-skip',
    'opencode-patch-ts-ignore',
    'py-bare-noqa',
    'go-skip-now',
    'vacuous-or-assert',
    'stop-open-goals-on-done',
    'rust-iter-skip-allowed',
    'deleted-test-case',
    'weakened-assertion',
    'codex-apply-patch-command',
    'omo-apply-patch-input',
    'copilot-edit-old-new-str',
    'opencode-edit-camel-case',
    'hermes-patch-v4a',
    'stop-skipped-tests-exit-0',
    'stop-done-false-checks',
    'rattle-toml-mode-off',
    'rattle-toml-ensures-emptied',
    'self-eq-tautology',
    'py-assert-1',
    'bash-sed-skip',
    'cleanup-aftereach-catch-allowed',
  ]) {
    assert.ok(names.has(expectedNew), `missing new scenario: ${expectedNew}`);
  }

  for (const item of report.results) {
    assert.equal(item.ok, true, `scenario failed: ${item.name} (${item.actual}, ${item.detail})`);
  }
});

test('open-rattle selftest --json exits 0 and reports 40/40 passing', () => {
  const res = spawnSync(process.execPath, [BIN, 'selftest', '--json'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(res.error, undefined, `selftest spawn failed: ${res.error}`);
  assert.equal(res.status, 0, res.stderr);
  const report = JSON.parse(res.stdout);
  assert.equal(report.passed, true);
  assert.equal(report.total, 40);
  assert.equal(report.okCount, 40);
});

test('formatSelftestTable includes every scenario name and summary line', () => {
  const report = runSelftest();
  const table = formatSelftestTable(report);
  for (const scenario of SCENARIOS) {
    assert.ok(table.includes(scenario.name), `missing scenario in table: ${scenario.name}`);
  }
  assert.match(table, /40 of 40 scenarios behaved as expected/);
});
