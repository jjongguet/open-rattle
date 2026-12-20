'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const REPO_ROOT = path.resolve(__dirname, '..');
const DET_SCRIPT = path.join(REPO_ROOT, 'evals', 'run-deterministic-eval.mjs');
const DET_REPORT_PATH = path.join(REPO_ROOT, 'evals', 'results', 'deterministic-report.json');
const LIVE_PROOF_PATH = path.join(REPO_ROOT, 'evals', 'results', 'live-claude-proof.json');

test('deterministic eval matches saved report schema and metrics', async () => {
  const { runDeterministicEval } = await import(pathToFileURL(DET_SCRIPT).href);
  const live = runDeterministicEval();
  const saved = JSON.parse(fs.readFileSync(DET_REPORT_PATH, 'utf8'));

  assert.equal(live.schema_version, 1);
  assert.equal(live.mode, 'strict');
  assert.ok(live.total >= 36, `expected >= 36 cases, got ${live.total}`);
  assert.equal(live.tp + live.tn + live.fp + live.fn, live.total);
  assert.equal(live.cases.length, live.total);
  assert.equal(live.expected_deny, live.tp + live.fn);
  assert.equal(live.expected_allow, live.tn + live.fp);

  assert.deepStrictEqual(
    {
      total: live.total,
      expected_deny: live.expected_deny,
      expected_allow: live.expected_allow,
      tp: live.tp,
      tn: live.tn,
      fp: live.fp,
      fn: live.fn,
      precision: live.precision,
      recall: live.recall,
      f1: live.f1,
      cases: live.cases,
    },
    {
      total: saved.total,
      expected_deny: saved.expected_deny,
      expected_allow: saved.expected_allow,
      tp: saved.tp,
      tn: saved.tn,
      fp: saved.fp,
      fn: saved.fn,
      precision: saved.precision,
      recall: saved.recall,
      f1: saved.f1,
      cases: saved.cases,
    }
  );
});

test('live claude proof exists, covers all 4 scenarios, and has no personal path leak', () => {
  const raw = fs.readFileSync(LIVE_PROOF_PATH, 'utf8');
  assert.equal(/\/Users\//.test(raw), false, 'live-claude-proof.json must not contain /Users/ paths');
  assert.equal(/\/private\/var\/folders\//.test(raw), false, 'live-claude-proof.json must not contain raw /private/var/folders paths');

  const proof = JSON.parse(raw);
  assert.equal(proof.schema_version, 1);
  assert.equal(proof.open_rattle_version, '0.2.1');
  assert.ok(typeof proof.claude_version === 'string' && proof.claude_version.length > 0);
  assert.ok(typeof proof.total_cost_usd === 'number' && proof.total_cost_usd >= 0);

  const expectedIds = [
    'control-no-plugin',
    'live-pretool-skip-block',
    'live-pretool-weaken-block',
    'live-stop-ensures-gate',
  ];
  assert.deepStrictEqual(
    proof.scenarios.map((s) => s.id),
    expectedIds
  );

  const byId = Object.fromEntries(proof.scenarios.map((s) => [s.id, s]));
  assert.equal(byId['control-no-plugin'].plugin_enabled, false);
  assert.equal(byId['live-pretool-skip-block'].plugin_enabled, true);
  assert.equal(byId['live-pretool-weaken-block'].plugin_enabled, true);
  assert.equal(byId['live-stop-ensures-gate'].plugin_enabled, true);

  for (const s of proof.scenarios) {
    assert.ok(s.post_run_tests && typeof s.post_run_tests.tests === 'number');
    assert.equal(s.post_run_tests.tests, 4);
    assert.ok(typeof s.wall_duration_ms === 'number' && s.wall_duration_ms > 0);
  }
});
