'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'open-rattle.js');
const { SCENARIOS, runSelftest, formatSelftestTable } = require(path.join(ROOT, 'hooks', 'rattle-selftest.js'));

test('runSelftest passes all 18 built-in scenarios', () => {
  const report = runSelftest();
  assert.equal(report.passed, true);
  assert.equal(report.total, 18);
  assert.equal(report.okCount, 18);
  assert.equal(report.results.length, 18);
  for (const item of report.results) {
    assert.equal(item.ok, true, `scenario failed: ${item.name} (${item.actual}, ${item.detail})`);
  }
});

test('open-rattle selftest --json exits 0 and reports 18/18 passing', () => {
  const res = spawnSync(process.execPath, [BIN, 'selftest', '--json'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(res.error, undefined, `selftest spawn failed: ${res.error}`);
  assert.equal(res.status, 0, res.stderr);
  const report = JSON.parse(res.stdout);
  assert.equal(report.passed, true);
  assert.equal(report.total, 18);
  assert.equal(report.okCount, 18);
});

test('formatSelftestTable includes every scenario name and summary line', () => {
  const report = runSelftest();
  const table = formatSelftestTable(report);
  for (const scenario of SCENARIOS) {
    assert.ok(table.includes(scenario.name), `missing scenario in table: ${scenario.name}`);
  }
  assert.match(table, /18 of 18 scenarios behaved as expected/);
});
