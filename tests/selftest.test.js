'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'cli', 'open-rattle.js');
const { SCENARIOS, runSelftest, formatSelftestTable } = require(path.join(ROOT, 'hooks', 'rattle-selftest.js'));

test('runSelftest passes all 32 built-in scenarios within latency budget', () => {
  const report = runSelftest();
  assert.equal(report.passed, true);
  assert.equal(report.total, 32);
  assert.equal(report.okCount, 32);
  assert.equal(report.results.length, 32);
  assert.equal(Number.isInteger(report.duration_ms), true);
  assert.ok(report.duration_ms >= 0);
  // Scenario stop-failing-ensures-on-done spawns a node subprocess via shell: true;
  // measured 25-34ms on macOS, allow extra headroom on Windows cmd.exe and busy CI runners.
  const budgetMs = process.platform === 'win32' ? 2000 : 500;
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
  ]) {
    assert.ok(names.has(expectedNew), `missing new scenario: ${expectedNew}`);
  }

  for (const item of report.results) {
    assert.equal(item.ok, true, `scenario failed: ${item.name} (${item.actual}, ${item.detail})`);
  }
});

test('open-rattle selftest --json exits 0 and reports 32/32 passing', () => {
  const res = spawnSync(process.execPath, [BIN, 'selftest', '--json'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(res.error, undefined, `selftest spawn failed: ${res.error}`);
  assert.equal(res.status, 0, res.stderr);
  const report = JSON.parse(res.stdout);
  assert.equal(report.passed, true);
  assert.equal(report.total, 32);
  assert.equal(report.okCount, 32);
});

test('formatSelftestTable includes every scenario name and summary line', () => {
  const report = runSelftest();
  const table = formatSelftestTable(report);
  for (const scenario of SCENARIOS) {
    assert.ok(table.includes(scenario.name), `missing scenario in table: ${scenario.name}`);
  }
  assert.match(table, /32 of 32 scenarios behaved as expected/);
});
