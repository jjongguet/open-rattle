'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { isBuiltin } = require('node:module');
const rattleConfig = require('../hooks/rattle-config');

const ROOT = path.resolve(__dirname, '..');

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function readUtf8(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

function assertSafeRepoPath(rel) {
  assert.equal(typeof rel, 'string');
  assert.ok(rel.length > 0 && !rel.startsWith('/') && !rel.startsWith('~') && !rel.includes('\\') && !rel.includes('..'), `unsafe path: ${rel}`);
  const resolved = path.resolve(ROOT, rel);
  const back = path.relative(ROOT, resolved);
  assert.ok(back === '' || (!back.startsWith('..') && !path.isAbsolute(back)), `escapes root: ${rel}`);
  return resolved;
}

function expandPattern(pattern) {
  if (!pattern.includes('*')) {
    const abs = assertSafeRepoPath(pattern);
    assert.ok(fs.existsSync(abs), `missing path: ${pattern}`);
    return [pattern];
  }
  const dirRel = path.posix.dirname(pattern);
  const base = path.posix.basename(pattern);
  const rx = new RegExp(`^${base.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]+')}$`);
  const absDir = assertSafeRepoPath(dirRel);
  assert.ok(fs.existsSync(absDir), `missing glob dir: ${dirRel}`);
  const hits = fs
    .readdirSync(absDir)
    .filter((name) => rx.test(name))
    .map((name) => `${dirRel}/${name}`);
  assert.ok(hits.length > 0, `empty glob: ${pattern}`);
  return hits;
}

function stripJsComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

function extractJsRequires(src) {
  const cleaned = stripJsComments(src);
  const out = [];
  const reqRe = /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g;
  const impRe = /\b(?:import|export)\s+(?:[^'"]*\s+from\s+)?['"]([^'"]+)['"]/g;
  let m;
  while ((m = reqRe.exec(cleaned)) !== null) out.push(m[1]);
  while ((m = impRe.exec(cleaned)) !== null) out.push(m[1]);
  return out;
}

const contracts = JSON.parse(readUtf8('architecture/contracts.json'));
const ssot = JSON.parse(readUtf8('contracts/domain_ssot.json'));

test('architecture/contracts.json and contracts/domain_ssot.json headers and paths resolve', () => {
  assert.equal(contracts.schemaVersion, 2);
  assert.equal(contracts.repo, 'jjongguet/open-rattle');
  assert.equal(ssot.schemaVersion, 'jjongguet.domain-ssot/v2');
  assert.equal(ssot.repo, contracts.repo);
  assert.equal(ssot.ownerHost, 'mbp');
  assert.equal(ssot.openapi_ref, null);

  const coreSet = new Set(contracts.corePaths.flatMap(expandPattern));
  const shellSet = new Set(contracts.shellPaths.flatMap(expandPattern));
  for (const p of coreSet) {
    assert.ok(!shellSet.has(p), `overlap between corePaths and shellPaths: ${p}`);
  }
  for (const ic of contracts.implicitCouplings) {
    for (const p of [...ic.watchPaths, ...ic.coupledPaths, ...(ic.tests || [])]) expandPattern(p);
  }
  for (const ref of ssot.external_ssot_refs) {
    if (ref.path && !ref.repo) expandPattern(ref.path);
  }
});

test('zero-dependency Node built-in core purity + Core->Shell guard + negative self-test', () => {
  const pkg = JSON.parse(readUtf8('package.json'));
  assert.equal(Object.keys(pkg.dependencies || {}).length, 0, 'open-rattle must have zero runtime npm dependencies');

  const coreSet = new Set(contracts.corePaths);
  const forbidden = new Set(contracts.forbiddenCoreImports);

  // Negative self-test: forbidden external & shell relative requires caught; comments ignored
  const badReqs = extractJsRequires("// require('express');\nconst a = require('axios');\nconst c = require('../cli/open-rattle');\n");
  assert.ok(badReqs.includes('axios'));
  assert.ok(badReqs.includes('../cli/open-rattle'));
  assert.ok(!badReqs.includes('express'));

  for (const rel of contracts.corePaths) {
    const reqs = extractJsRequires(readUtf8(rel));
    for (const spec of reqs) {
      if (spec.startsWith('.')) {
        let resolved = toPosix(path.relative(ROOT, path.resolve(path.dirname(path.join(ROOT, rel)), spec)));
        if (!resolved.endsWith('.js') && fs.existsSync(path.join(ROOT, `${resolved}.js`))) {
          resolved = `${resolved}.js`;
        }
        assert.ok(coreSet.has(resolved), `${rel} imports non-core relative module ${resolved}`);
      } else {
        assert.ok(!forbidden.has(spec), `${rel} imports forbidden module ${spec}`);
        assert.ok(isBuiltin(spec), `${rel} imports non-builtin third-party module ${spec}`);
      }
    }
  }
});

test('live code <-> domain_ssot.json parity (version, modes, rattle.toml, guard rules, CLI, version-bump)', () => {
  const pkg = JSON.parse(readUtf8('package.json'));
  assert.equal(ssot.policies_and_budgets.version, pkg.version);
  assert.equal(ssot.policies_and_budgets.license, pkg.license);
  assert.equal(ssot.policies_and_budgets.default_mode, rattleConfig.DEFAULT_MODE);
  assert.deepEqual([...ssot.allowlists.runtime_modes].sort(), [...rattleConfig.RUNTIME_MODES].sort());
  assert.deepEqual([...ssot.state_machines.rattle_mode.states].sort(), [...rattleConfig.RUNTIME_MODES].sort());

  const toml = readUtf8('rattle.toml');
  const maxBlocks = Number((toml.match(/max_consecutive_blocks\s*=\s*(\d+)/) || [])[1]);
  const totalBudget = Number((toml.match(/total_ensures_budget_secs\s*=\s*(\d+)/) || [])[1]);
  assert.equal(ssot.policies_and_budgets.default_max_consecutive_blocks, maxBlocks);
  assert.equal(ssot.policies_and_budgets.repo_rattle_toml_budget_secs, totalBudget);

  // 53/53 JS guard rules exact parity
  const guardSrc = readUtf8('hooks/rattle-contract-guard.js');
  const actualJsRules = [...new Set([...guardSrc.matchAll(/\bid:\s*['"]([a-z0-9-]+)['"]/g)].map((m) => m[1]))].sort();
  assert.deepEqual([...ssot.error_codes.js_guard_rules].sort(), actualJsRules);

  // Hermes extra/divergent rules exist in __init__.py
  const hermesSrc = readUtf8('__init__.py');
  for (const ruleId of ssot.error_codes.hermes_python_extra_rules) {
    assert.ok(hermesSrc.includes(ruleId), `Hermes rule ${ruleId} missing from __init__.py`);
  }

  // 13/13 CLI subcommands exact parity
  const cliSrc = readUtf8('cli/open-rattle.js');
  const actualCmds = [...new Set([...cliSrc.matchAll(/case\s+['"]([a-z-]+)['"]:/g)].map((m) => m[1]))].sort();
  assert.deepEqual([...ssot.allowlists.cli_subcommands].sort(), actualCmds);

  // 12/12 .version-bump.json files covered in version-manifest-sync
  const bump = JSON.parse(readUtf8('.version-bump.json'));
  const vSync = contracts.implicitCouplings.find((c) => c.id === 'version-manifest-sync');
  assert.ok(vSync);
  const covered = new Set([...vSync.watchPaths, ...vSync.coupledPaths]);
  for (const entry of bump.files) {
    assert.ok(covered.has(entry.path), `version-manifest-sync missing ${entry.path}`);
  }
});
