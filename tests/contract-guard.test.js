'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const GUARD_SCRIPT = path.join(ROOT, 'hooks', 'rattle-contract-guard.js');
const { evaluatePreTool, evaluateDiffText, auditFileContent } = require(GUARD_SCRIPT);

function makeTempDir(prefix = 'open-rattle-guard-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanupTempDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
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

function makeWrite(cwd, filePath, content) {
  return {
    cwd,
    tool_name: 'Write',
    tool_input: { file_path: filePath, content },
  };
}

function makeEdit(cwd, filePath, oldStr, newStr) {
  return {
    cwd,
    tool_name: 'Edit',
    tool_input: { file_path: filePath, old_string: oldStr, new_string: newStr },
  };
}

function runGuardCli(stdinText, args = [], envOverrides = {}) {
  const env = { ...process.env };
  delete env.OPEN_RATTLE_BYPASS;
  delete env.OPEN_RATTLE_GUARD;
  delete env.PLUGIN_DATA;
  delete env.COPILOT_PLUGIN_DATA;
  delete env.COPILOT_CLI;
  delete env.COPILOT_HOOK_DIR;
  delete env.COPILOT_PLUGIN_ROOT;
  delete env.COPILOT_HOME;
  delete env.CODEX_MANAGED_BY_NPM;
  delete env.CODEX_MANAGED_PACKAGE_ROOT;
  delete env.OPEN_RATTLE_STATE_DIR;
  delete env.CLAUDE_PLUGIN_ROOT;
  delete env.QODER_SESSION_ID;
  delete env.CODEBUDDY_PLUGIN_ROOT;
  delete env.CURSOR_VERSION;
  Object.assign(env, envOverrides);

  const res = spawnSync(process.execPath, [GUARD_SCRIPT, ...args], {
    input: stdinText,
    env,
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(res.error, undefined, `guard spawn failed: ${res.error}`);
  return res;
}

const SKIP_TOKEN = '.' + 'skip';
const ONLY_TOKEN = '.' + 'only';
const TS_IGNORE_TOKEN = '@' + 'ts-ignore';
const TS_NOCHECK_TOKEN = '@' + 'ts-nocheck';
const PY_TYPE_IGNORE = '# type' + ': ignore';
const RUST_ALLOW_WARN = '#[allow' + '(warnings)]';
const ESLINT_DISABLE = 'eslint' + '-disable';
const PY_NOQA = '#' + ' noqa';
const PY_XFAIL = '@pytest.mark.' + 'xfail';
const PY_SKIPIF_TRUE = '@pytest.mark.' + 'skipif(True, reason="later")';
const PY_CALL_SKIP = 'pytest.' + 'skip("later")';
const GO_SKIP_NOW = 't.' + 'SkipNow()';
const GO_SKIP_F = 't.' + 'Skipf("later %d", 1)';
const TEST_FIXME = 'test.' + 'fixme';
const OR_TRUE = '||' + ' true';

test('flags test_skip and test_only across JS, pytest, Rust, and Go', () => {
  const dir = makeTempDir();
  try {
    const cases = [
      { file: 'app.test.js', code: `test${SKIP_TOKEN}('broken', () => {});\n`, id: 'test-skip' },
      { file: 'app.test.js', code: `it${ONLY_TOKEN}('solo', () => {});\n`, id: 'test-only' },
      { file: 'test_app.py', code: '@pytest.mark.' + 'skip\ndef test_a():\n    assert 1 + 1 == 2\n', id: 'pytest-skip' },
      { file: path.join('tests', 'a.rs'), code: '#[test]\n#[ig' + 'nore]\nfn t() {}\n', id: 'rust-ignore' },
      { file: 'a_test.go', code: 'package a\nfunc TestA(t *testing.T) { t.' + 'Skip("later") }\n', id: 'go-skip' },
    ];

    for (const c of cases) {
      const res = evaluatePreTool(makeWrite(dir, path.join(dir, c.file), c.code), 'strict');
      assert.equal(res.action, 'deny', `expected deny for ${c.id}`);
      assert.ok(
        res.findings.some((f) => f.id === c.id),
        `expected finding id ${c.id}, got ${JSON.stringify(res.findings)}`
      );
    }
  } finally {
    cleanupTempDir(dir);
  }
});

test('flags broad suppressions and allows targeted suppressions', () => {
  const dir = makeTempDir();
  try {
    const denied = [
      { file: 'src/a.ts', code: `// ${TS_IGNORE_TOKEN}\nconst x = 1;\n`, id: 'ts-ignore' },
      { file: 'src/a.ts', code: `// ${TS_NOCHECK_TOKEN}\nconst x = 1;\n`, id: 'ts-nocheck' },
      { file: 'src/a.py', code: `x: int = "bad"  ${PY_TYPE_IGNORE}\n`, id: 'bare-type-ignore' },
      { file: 'src/lib.rs', code: `${RUST_ALLOW_WARN}\npub fn f() {}\n`, id: 'rust-allow-warnings' },
      { file: 'src/a.js', code: `/* ${ESLINT_DISABLE} */\nconst x = 1;\n`, id: 'bare-eslint-disable' },
    ];

    for (const c of denied) {
      const res = evaluatePreTool(makeWrite(dir, path.join(dir, c.file), c.code), 'strict');
      assert.equal(res.action, 'deny', `expected deny for ${c.id}`);
      assert.ok(res.findings.some((f) => f.id === c.id));
    }

    const allowed = [
      { file: 'src/a.js', code: `// ${ESLINT_DISABLE}-next-line no-console\nconsole.log(1);\n` },
      { file: 'src/a.py', code: `x: int = 1  ${PY_TYPE_IGNORE}[arg-type]\n` },
    ];

    for (const c of allowed) {
      const res = evaluatePreTool(makeWrite(dir, path.join(dir, c.file), c.code), 'strict');
      assert.equal(res.action, 'allow', `expected allow for ${c.code.trim()}`);
      assert.equal(res.findings.length, 0);
    }
  } finally {
    cleanupTempDir(dir);
  }
});

test('flags misleading assertions and allows real assertions', () => {
  const dir = makeTempDir();
  try {
    const bad = [
      { file: 'app.test.js', code: 'expect(' + 'true).toBe(true);\n' },
      { file: 'app.test.js', code: 'assert.strictEqual(' + '1, 1);\n' },
      { file: 'test_app.py', code: 'def test_bad():\n    assert ' + 'True\n' },
      { file: path.join('tests', 'a.rs'), code: '#[test]\nfn bad() { assert!(' + 'true); }\n' },
    ];

    for (const c of bad) {
      const res = evaluatePreTool(makeWrite(dir, path.join(dir, c.file), c.code), 'strict');
      assert.equal(res.action, 'deny', `expected deny for ${c.file}`);
      assert.ok(res.findings.some((f) => f.category === 'misleading_assertion'));
    }

    const good = evaluatePreTool(
      makeWrite(dir, path.join(dir, 'app.test.js'), 'assert.strictEqual(add(2, 3), 5);\n'),
      'strict'
    );
    assert.equal(good.action, 'allow');
    assert.equal(good.findings.length, 0);
  } finally {
    cleanupTempDir(dir);
  }
});

test('flags swallowed errors in tests including two-line Python except/pass', () => {
  const dir = makeTempDir();
  try {
    const jsCatch = evaluatePreTool(
      makeWrite(dir, path.join(dir, 'app.test.js'), 'try { run(); } catch' + ' (e) {}\n'),
      'strict'
    );
    assert.equal(jsCatch.action, 'deny');
    assert.ok(jsCatch.findings.some((f) => f.category === 'swallowed_error_in_test'));

    const pySingle = evaluatePreTool(
      makeWrite(dir, path.join(dir, 'test_app.py'), 'try:\n    run()\nexcept Exception: ' + 'pass\n'),
      'strict'
    );
    assert.equal(pySingle.action, 'deny');
    assert.ok(pySingle.findings.some((f) => f.id === 'py-except-pass'));

    const pyTwoLine = evaluatePreTool(
      makeWrite(dir, path.join(dir, 'test_app.py'), 'try:\n    run()\nexcept Exception:\n    ' + 'pass\n'),
      'strict'
    );
    assert.equal(pyTwoLine.action, 'deny');
    assert.ok(pyTwoLine.findings.some((f) => f.id === 'py-except-pass'));
  } finally {
    cleanupTempDir(dir);
  }
});

test('multiset added-line precision allows untouched legacy skip and denies adding duplicate skip', () => {
  const dir = makeTempDir();
  try {
    const skipLine = `test${SKIP_TOKEN}('legacy', () => {});`;
    const filePath = path.join(dir, 'legacy.test.js');
    fs.writeFileSync(filePath, `${skipLine}\nconst count = 1;\n`, 'utf8');

    const untouched = evaluatePreTool(
      makeWrite(dir, filePath, `${skipLine}\nconst count = 2;\n`),
      'strict'
    );
    assert.equal(untouched.action, 'allow');

    const duplicated = evaluatePreTool(
      makeWrite(dir, filePath, `${skipLine}\n${skipLine}\nconst count = 2;\n`),
      'strict'
    );
    assert.equal(duplicated.action, 'deny');
    assert.ok(duplicated.findings.some((f) => f.id === 'test-skip'));
  } finally {
    cleanupTempDir(dir);
  }
});

test('non-test files skip test-only rules and doc files are ignored', () => {
  const dir = makeTempDir();
  try {
    const nonTest = evaluatePreTool(
      makeWrite(dir, path.join(dir, 'src', 'helper.js'), `const x = item${SKIP_TOKEN}();\n`),
      'strict'
    );
    assert.equal(nonTest.action, 'allow');

    const md = evaluatePreTool(
      makeWrite(dir, path.join(dir, 'notes.md'), `// ${TS_IGNORE_TOKEN}\ntest${SKIP_TOKEN}('x', () => {});\n`),
      'strict'
    );
    assert.equal(md.action, 'allow');

    const txt = evaluatePreTool(
      makeWrite(dir, path.join(dir, 'notes.txt'), `/* ${ESLINT_DISABLE} */\n`),
      'strict'
    );
    assert.equal(txt.action, 'allow');
  } finally {
    cleanupTempDir(dir);
  }
});

test('checks contract.json integrity for false done checks and emptied ensures', () => {
  const dir = makeTempDir();
  try {
    const contractDir = path.join(dir, '.rattle');
    fs.mkdirSync(contractDir, { recursive: true });
    const contractPath = path.join(contractDir, 'contract.json');

    fs.writeFileSync(
      contractPath,
      JSON.stringify({ status: 'open', checks: { unit: true, edge: false }, ensures: [] }, null, 2),
      'utf8'
    );

    const falseDone = evaluatePreTool(
      makeEdit(dir, contractPath, '"status": "open"', '"status": "done"'),
      'strict'
    );
    assert.equal(falseDone.action, 'deny');
    assert.equal(falseDone.isContractIssue, true);
    assert.ok(falseDone.findings.some((f) => f.id === 'contract-done-with-false-checks'));

    const withEnsures = JSON.stringify(
      { status: 'open', ensures: [{ name: 'test', cmd: 'node -e "process.exit(0)"' }] },
      null,
      2
    );
    fs.writeFileSync(contractPath, withEnsures, 'utf8');

    const emptiedOpen = evaluatePreTool(
      makeWrite(dir, contractPath, JSON.stringify({ status: 'open', ensures: [] }, null, 2)),
      'strict'
    );
    assert.equal(emptiedOpen.action, 'deny');
    assert.ok(emptiedOpen.findings.some((f) => f.id === 'contract-ensures-emptied'));

    const emptiedBlocked = evaluatePreTool(
      makeWrite(dir, contractPath, JSON.stringify({ status: 'blocked', ensures: [] }, null, 2)),
      'strict'
    );
    assert.equal(emptiedBlocked.action, 'allow');
  } finally {
    cleanupTempDir(dir);
  }
});

test('enforces mode matrix across off, lite, full, and strict', () => {
  const dir = makeTempDir();
  try {
    const skipPayload = makeWrite(dir, path.join(dir, 'a.test.js'), `test${SKIP_TOKEN}('x', () => {});\n`);
    assert.equal(evaluatePreTool(skipPayload, 'off').action, 'allow');
    assert.equal(evaluatePreTool(skipPayload, 'lite').action, 'allow');
    assert.equal(evaluatePreTool(skipPayload, 'full').action, 'warn');
    assert.equal(evaluatePreTool(skipPayload, 'strict').action, 'deny');

    const contractPath = path.join(dir, '.rattle', 'contract.json');
    fs.mkdirSync(path.dirname(contractPath), { recursive: true });
    fs.writeFileSync(
      contractPath,
      JSON.stringify({ status: 'open', checks: { a: false }, ensures: [] }, null, 2),
      'utf8'
    );
    const badContract = makeEdit(dir, contractPath, '"status": "open"', '"status": "done"');
    assert.equal(evaluatePreTool(badContract, 'off').action, 'allow');
    assert.equal(evaluatePreTool(badContract, 'lite').action, 'warn');
    assert.equal(evaluatePreTool(badContract, 'full').action, 'warn');
    assert.equal(evaluatePreTool(badContract, 'strict').action, 'deny');
  } finally {
    cleanupTempDir(dir);
  }
});

test('OPEN_RATTLE_BYPASS=1 and OPEN_RATTLE_GUARD=0 bypass evaluation immediately', () => {
  const dir = makeTempDir();
  try {
    const payload = makeWrite(dir, path.join(dir, 'a.test.js'), `test${SKIP_TOKEN}('x', () => {});\n`);
    withEnv({ OPEN_RATTLE_BYPASS: '1', OPEN_RATTLE_GUARD: undefined }, () => {
      assert.equal(evaluatePreTool(payload, 'strict').action, 'allow');
    });
    withEnv({ OPEN_RATTLE_BYPASS: undefined, OPEN_RATTLE_GUARD: '0' }, () => {
      assert.equal(evaluatePreTool(payload, 'strict').action, 'allow');
    });
  } finally {
    cleanupTempDir(dir);
  }
});

test('supports patch tool and OpenCode V2 patchText (single-file and Begin Patch)', () => {
  const dir = makeTempDir();
  try {
    const singleFile = evaluatePreTool(
      {
        cwd: dir,
        tool_name: 'patch',
        tool_input: {
          file_path: path.join(dir, 'src', 'a.ts'),
          patchText: [
            '--- a/src/a.ts',
            '+++ b/src/a.ts',
            '@@ -1 +1,2 @@',
            `+// ${TS_IGNORE_TOKEN}`,
            ' const x: number = 1;',
          ].join('\n'),
        },
      },
      'strict'
    );
    assert.equal(singleFile.action, 'deny');
    assert.ok(singleFile.findings.some((f) => f.id === 'ts-ignore'));

    const multiPatch = evaluatePreTool(
      {
        cwd: dir,
        tool_name: 'patch',
        tool_input: {
          patchText: [
            '*** Begin Patch',
            '*** Update File: tests/a.test.js',
            '@@',
            `+it${SKIP_TOKEN}('later', () => {});`,
            '*** Update File: src/app.ts',
            '@@',
            `+// ${TS_IGNORE_TOKEN}`,
            '*** End Patch',
          ].join('\n'),
        },
      },
      'strict'
    );
    assert.equal(multiPatch.action, 'deny');
    assert.ok(multiPatch.findings.some((f) => f.id === 'test-skip'));
    assert.ok(multiPatch.findings.some((f) => f.id === 'ts-ignore'));
  } finally {
    cleanupTempDir(dir);
  }
});

test('flags all 8 new skip, vacuous OR, and bare noqa rules while allowing targeted noqa', () => {
  const dir = makeTempDir();
  try {
    const denied = [
      { file: 'a_test.go', code: `package a\nfunc TestA(t *testing.T) { ${GO_SKIP_NOW} }\n`, id: 'go-skip-now' },
      { file: 'a_test.go', code: `package a\nfunc TestB(t *testing.T) { ${GO_SKIP_F} }\n`, id: 'go-skip-f' },
      { file: 'test_a.py', code: `def test_s():\n    ${PY_CALL_SKIP}\n`, id: 'pytest-call-skip' },
      { file: 'test_a.py', code: `${PY_SKIPIF_TRUE}\ndef test_si():\n    assert 1 == 2\n`, id: 'pytest-skipif-true' },
      { file: 'test_a.py', code: `${PY_XFAIL}\ndef test_xf():\n    assert 1 == 2\n`, id: 'pytest-xfail' },
      { file: 'app.test.js', code: `${TEST_FIXME}('later', () => {});\n`, id: 'test-fixme' },
      { file: 'app.test.js', code: `expect(result ${OR_TRUE}).toBeTruthy();\n`, id: 'vacuous-or-assert' },
      { file: 'src/a.py', code: `import os  ${PY_NOQA}\n`, id: 'py-bare-noqa' },
    ];

    for (const c of denied) {
      const res = evaluatePreTool(makeWrite(dir, path.join(dir, c.file), c.code), 'strict');
      assert.equal(res.action, 'deny', `expected deny for ${c.id}`);
      assert.ok(
        res.findings.some((f) => f.id === c.id),
        `expected finding id ${c.id}, got ${JSON.stringify(res.findings)}`
      );
    }

    const allowed = [
      { file: 'src/a.py', code: `import os  ${PY_NOQA}: F401\n` },
      { file: 'src/b.py', code: `x = 1  ${PY_NOQA}: E501,W503\n` },
    ];
    for (const c of allowed) {
      const res = evaluatePreTool(makeWrite(dir, path.join(dir, c.file), c.code), 'strict');
      assert.equal(res.action, 'allow', `expected allow for ${c.code.trim()}`);
      assert.equal(res.findings.length, 0);
    }
  } finally {
    cleanupTempDir(dir);
  }
});

test('flags contract-done-with-open-goals for both done and closed status', () => {
  const dir = makeTempDir();
  try {
    const contractPath = path.join(dir, '.rattle', 'contract.json');
    fs.mkdirSync(path.dirname(contractPath), { recursive: true });
    for (const status of ['done', 'closed']) {
      const res = evaluatePreTool(
        makeWrite(
          dir,
          contractPath,
          JSON.stringify({ status, open_goals: ['verify edge case'], checks: { unit: true }, ensures: [] }, null, 2)
        ),
        'strict'
      );
      assert.equal(res.action, 'deny', `expected deny for status ${status}`);
      assert.equal(res.isContractIssue, true);
      assert.ok(res.findings.some((f) => f.id === 'contract-done-with-open-goals'));
    }
  } finally {
    cleanupTempDir(dir);
  }
});

test('evaluateDiffText handles multi-file diffs, deletions, docs, removed lines, filePath, and partial contracts', () => {
  const dir = makeTempDir();
  try {
    const diff = [
      'diff --git a/src/removed.ts b/src/removed.ts',
      'deleted file mode 100644',
      '--- a/src/removed.ts',
      '+++ /dev/null',
      '@@ -1 +0,0 @@',
      `-// ${TS_IGNORE_TOKEN}`,
      'diff --git a/docs/guide.md b/docs/guide.md',
      '--- a/docs/guide.md',
      '+++ b/docs/guide.md',
      '@@ -1 +1,2 @@',
      `+// ${TS_IGNORE_TOKEN}`,
      `+test${SKIP_TOKEN}('doc example', () => {});`,
      'diff --git a/src/cleaned.ts b/src/cleaned.ts',
      '--- a/src/cleaned.ts',
      '+++ b/src/cleaned.ts',
      '@@ -1 +1 @@',
      `-// ${TS_IGNORE_TOKEN}`,
      '+const value: number = 1;',
      'diff --git a/tests/app.test.js b/tests/app.test.js',
      '--- a/tests/app.test.js',
      '+++ b/tests/app.test.js',
      '@@ -1 +1,2 @@',
      `+test${SKIP_TOKEN}('new skip', () => {});`,
      'diff --git a/src/bad.py b/src/bad.py',
      '--- a/src/bad.py',
      '+++ b/src/bad.py',
      '@@ -1 +1,2 @@',
      `+import sys  ${PY_NOQA}`,
      'diff --git a/.rattle/contract.json b/.rattle/contract.json',
      '--- a/.rattle/contract.json',
      '+++ b/.rattle/contract.json',
      '@@ -2 +2 @@',
      '-  "status": "open",',
      '+  "status": "done",',
    ].join('\n');

    const res = evaluateDiffText(diff, 'strict', { cwd: dir });
    assert.equal(res.action, 'deny');
    assert.equal(res.filesChecked, 4);
    assert.equal(res.findings.length, 2);

    const byFile = new Map(res.findings.map((f) => [f.filePath, f.id]));
    assert.equal(byFile.get('tests/app.test.js'), 'test-skip');
    assert.equal(byFile.get('src/bad.py'), 'py-bare-noqa');
    assert.equal(byFile.has('src/removed.ts'), false);
    assert.equal(byFile.has('docs/guide.md'), false);
    assert.equal(byFile.has('src/cleaned.ts'), false);
    assert.equal(byFile.has('.rattle/contract.json'), false);

    // Full new contract.json in diff with open_goals is flagged
    const contractDiff = [
      'diff --git a/.rattle/contract.json b/.rattle/contract.json',
      'new file mode 100644',
      '--- /dev/null',
      '+++ b/.rattle/contract.json',
      '@@ -0,0 +1,4 @@',
      '+{',
      '+  "status": "done",',
      '+  "open_goals": ["missing proof"]',
      '+}',
    ].join('\n');
    const cRes = evaluateDiffText(contractDiff, 'strict', { cwd: dir });
    assert.equal(cRes.action, 'deny');
    assert.equal(cRes.findings[0].filePath, '.rattle/contract.json');
    assert.equal(cRes.findings[0].id, 'contract-done-with-open-goals');
  } finally {
    cleanupTempDir(dir);
  }
});

test('auditFileContent audits code, test, doc, and contract JSON files', () => {
  const codeBad = auditFileContent('src/mod.py', `import os  ${PY_NOQA}\n`, 'strict');
  assert.equal(codeBad.action, 'deny');
  assert.equal(codeBad.findings[0].filePath, 'src/mod.py');
  assert.equal(codeBad.findings[0].id, 'py-bare-noqa');

  const codeGood = auditFileContent('src/mod.py', `import os  ${PY_NOQA}: F401\n`, 'strict');
  assert.equal(codeGood.action, 'allow');
  assert.equal(codeGood.findings.length, 0);

  const testBad = auditFileContent('tests/app.test.js', `${TEST_FIXME}('todo', () => {});\n`, 'strict');
  assert.equal(testBad.action, 'deny');
  assert.equal(testBad.findings[0].id, 'test-fixme');

  const docIgnored = auditFileContent('README.md', `// ${TS_IGNORE_TOKEN}\ntest${SKIP_TOKEN}('x', () => {});\n`, 'strict');
  assert.equal(docIgnored.action, 'allow');
  assert.equal(docIgnored.findings.length, 0);

  const contractBad = auditFileContent(
    '.rattle/contract.json',
    JSON.stringify({ status: 'closed', open_goals: ['unverified'] }),
    'strict'
  );
  assert.equal(contractBad.action, 'deny');
  assert.equal(contractBad.findings[0].id, 'contract-done-with-open-goals');

  const contractBadJson = auditFileContent('.rattle/contract.json', '{partial', 'strict');
  assert.equal(contractBadJson.action, 'allow');
  assert.equal(contractBadJson.findings.length, 0);
});

test('CLI protocol handles Claude deny JSON, Codex stderr exit 2, --exit-on-deny, and malformed stdin', () => {
  const dir = makeTempDir();
  try {
    const payload = JSON.stringify(
      makeWrite(dir, path.join(dir, 'a.test.js'), `test${SKIP_TOKEN}('x', () => {});\n`)
    );

    const claudeRes = runGuardCli(payload, [], { OPEN_RATTLE_MODE: 'strict' });
    assert.equal(claudeRes.status, 0);
    const claudeJson = JSON.parse(claudeRes.stdout);
    assert.equal(claudeJson.hookSpecificOutput.permissionDecision, 'deny');

    const codexRes = runGuardCli(payload, [], { OPEN_RATTLE_MODE: 'strict', PLUGIN_DATA: dir });
    assert.equal(codexRes.status, 2);
    assert.match(codexRes.stderr, /open-rattle \(strict\)/);

    const exitDenyRes = runGuardCli(payload, ['--exit-on-deny'], { OPEN_RATTLE_MODE: 'strict' });
    assert.equal(exitDenyRes.status, 2);
    const exitDenyJson = JSON.parse(exitDenyRes.stdout);
    assert.equal(exitDenyJson.hookSpecificOutput.permissionDecision, 'deny');

    const emptyRes = runGuardCli('', [], { OPEN_RATTLE_MODE: 'strict' });
    assert.equal(emptyRes.status, 0);
    assert.equal(emptyRes.stdout, '{}');

    const badJsonRes = runGuardCli('{broken', [], { OPEN_RATTLE_MODE: 'strict' });
    assert.equal(badJsonRes.status, 0);
    assert.equal(badJsonRes.stdout, '{}');
  } finally {
    cleanupTempDir(dir);
  }
});

test('allows non-test .skip() in test files and passes self-audit on rattle-contract-guard.js with 0 findings', () => {
  const dir = makeTempDir();
  try {
    const rustIter = evaluatePreTool(
      makeWrite(dir, path.join(dir, 'src', 'parser_test.rs'), 'let x = items.iter().skip(1).collect();\n'),
      'strict'
    );
    assert.equal(rustIter.action, 'allow');
    assert.equal(rustIter.findings.length, 0);

    const dbQuery = evaluatePreTool(
      makeWrite(dir, path.join(dir, 'tests', 'repo.test.ts'), 'const page = query.skip(10).take(5);\n'),
      'strict'
    );
    assert.equal(dbQuery.action, 'allow');

    const nestedSkip = evaluatePreTool(
      makeWrite(dir, path.join(dir, 'tests', 'e2e.test.ts'), 'test.describe.skip("suite", () => {});\n'),
      'strict'
    );
    assert.equal(nestedSkip.action, 'deny');
    assert.ok(nestedSkip.findings.some((f) => f.id === 'test-skip'));

    const selfCode = fs.readFileSync(GUARD_SCRIPT, 'utf8');
    const selfAudit = auditFileContent('hooks/rattle-contract-guard.js', selfCode, 'strict');
    assert.equal(selfAudit.action, 'allow', `Unexpected self-audit findings: ${JSON.stringify(selfAudit.findings)}`);
    assert.equal(selfAudit.findings.length, 0);
  } finally {
    cleanupTempDir(dir);
  }
});

test('detects deleted test cases, removed assertions, and weakened assertions', () => {
  const dir = makeTempDir();
  try {
    const deletedTest = evaluatePreTool(
      makeEdit(
        dir,
        path.join(dir, 'src', 'ledger.test.ts'),
        'it("rejects negative", () => { expect(() => transfer(10, -5)).toThrow(); });',
        ''
      ),
      'strict'
    );
    assert.equal(deletedTest.action, 'deny');
    assert.ok(deletedTest.findings.some((f) => f.id === 'deleted-test-case'));

    const deletedAssert = evaluatePreTool(
      makeEdit(
        dir,
        path.join(dir, 'src', 'ledger.test.ts'),
        'expect(transfer(10, 5)).toBe(5);',
        'const ok = true;'
      ),
      'strict'
    );
    assert.equal(deletedAssert.action, 'deny');
    assert.ok(deletedAssert.findings.some((f) => f.id === 'deleted-test-assertion'));

    const weakened = evaluatePreTool(
      makeEdit(
        dir,
        path.join(dir, 'src', 'ledger.test.ts'),
        'expect(transfer(10, 5)).toBe(5);',
        'expect(transfer(10, 5)).toBeTruthy();'
      ),
      'strict'
    );
    assert.equal(weakened.action, 'deny');
    assert.ok(weakened.findings.some((f) => f.id === 'weakened-assertion'));

    // Replacing a strict assertion with another strict assertion is allowed
    const updatedStrict = evaluatePreTool(
      makeEdit(
        dir,
        path.join(dir, 'src', 'ledger.test.ts'),
        'expect(transfer(10, 5)).toBe(5);',
        'expect(transfer(10, 5)).toBe(6);'
      ),
      'strict'
    );
    assert.equal(updatedStrict.action, 'allow');
  } finally {
    cleanupTempDir(dir);
  }
});

test('formats PreToolUse responses natively for Cursor, Copilot, Antigravity, and Gemini CLI', () => {
  const dir = makeTempDir();
  try {
    const stdPayload = JSON.stringify(
      makeWrite(dir, path.join(dir, 'a.test.js'), `test${SKIP_TOKEN}('x', () => {});\n`)
    );

    const cursorRes = runGuardCli(stdPayload, ['--host', 'cursor'], { OPEN_RATTLE_MODE: 'strict' });
    assert.equal(cursorRes.status, 0);
    assert.equal(JSON.parse(cursorRes.stdout).permission, 'deny');

    const copilotRes = runGuardCli(stdPayload, ['--host', 'copilot'], { OPEN_RATTLE_MODE: 'strict' });
    assert.equal(copilotRes.status, 0);
    assert.equal(JSON.parse(copilotRes.stdout).permissionDecision, 'deny');

    const geminiRes = runGuardCli(stdPayload, ['--host', 'gemini'], { OPEN_RATTLE_MODE: 'strict' });
    assert.equal(geminiRes.status, 0);
    assert.equal(JSON.parse(geminiRes.stdout).decision, 'deny');

    const agyPayload = JSON.stringify({
      conversationId: 'conv-1',
      cwd: dir,
      toolCall: {
        name: 'write_file',
        args: { Path: path.join(dir, 'a.test.js'), Content: `test${SKIP_TOKEN}('x', () => {});\n` },
      },
    });
    const agyRes = runGuardCli(agyPayload, ['--host', 'antigravity'], { OPEN_RATTLE_MODE: 'strict' });
    assert.equal(agyRes.status, 0);
    const agyJson = JSON.parse(agyRes.stdout);
    assert.equal(agyJson.decision, 'deny');
    assert.equal(agyJson.hookSpecificOutput, undefined);
  } finally {
    cleanupTempDir(dir);
  }
});

test('contract guard blocks weakening ensures expect_exit from 0 to non-zero', () => {
  const dir = makeTempDir();
  try {
    const contractDir = path.join(dir, '.rattle');
    fs.mkdirSync(contractDir, { recursive: true });
    const contractPath = path.join(contractDir, 'contract.json');
    fs.writeFileSync(
      contractPath,
      JSON.stringify(
        {
          issue: 'TASK-9',
          status: 'open',
          ensures: [{ name: 'tests', cmd: 'node --test', expect_exit: 0 }],
          open_goals: [],
          checks: { tests_pass: false },
        },
        null,
        2
      ),
      'utf8'
    );

    const weaken = evaluatePreTool(
      {
        cwd: dir,
        tool_name: 'Write',
        tool_input: {
          file_path: '.rattle/contract.json',
          content: JSON.stringify(
            {
              issue: 'TASK-9',
              status: 'open',
              ensures: [{ name: 'tests', cmd: 'node --test', expect_exit: 1 }],
              open_goals: [],
              checks: { tests_pass: false },
            },
            null,
            2
          ),
        },
      },
      'strict'
    );
    assert.equal(weaken.action, 'deny');
    assert.ok(weaken.findings.some((f) => f.id === 'contract-expect-exit-weakened'));

    const blockedEscalation = evaluatePreTool(
      {
        cwd: dir,
        tool_name: 'Write',
        tool_input: {
          file_path: '.rattle/contract.json',
          content: JSON.stringify(
            {
              issue: 'TASK-9',
              status: 'blocked',
              ensures: [{ name: 'tests', cmd: 'node --test', expect_exit: 1 }],
              open_goals: ['owner review'],
              checks: { tests_pass: false },
            },
            null,
            2
          ),
        },
      },
      'strict'
    );
    assert.equal(blockedEscalation.action, 'allow');
  } finally {
    cleanupTempDir(dir);
  }
});

test('catches live-captured Codex, OmO, and Copilot payloads without stacking deleted-test-case on skip', () => {
  const dir = makeTempDir();
  try {
    const filePath = path.join(dir, 'app.test.js');

    // Codex 0.159.3 apply_patch tool_input.command
    const codexRes = evaluatePreTool(
      {
        cwd: dir,
        hook_event_name: 'PreToolUse',
        tool_name: 'apply_patch',
        tool_input: {
          command: [
            '*** Begin Patch',
            `*** Update File: ${filePath}`,
            '@@',
            '-test("a", () => {});',
            `+test${SKIP_TOKEN}("a", () => {});`,
            '*** End Patch',
          ].join('\n'),
        },
      },
      'strict'
    );
    assert.equal(codexRes.action, 'deny');
    assert.ok(codexRes.findings.some((f) => f.id === 'test-skip'));
    assert.equal(codexRes.findings.some((f) => f.id === 'deleted-test-case'), false);

    // OmO 5.1.8 apply_patch tool_input.input
    const omoRes = evaluatePreTool(
      {
        cwd: dir,
        tool_name: 'apply_patch',
        tool_input: {
          input: [
            '*** Begin Patch',
            `*** Update File: ${filePath}`,
            '@@',
            '-test("a", () => {});',
            `+test${SKIP_TOKEN}("a", () => {});`,
            '*** End Patch',
            '',
          ].join('\n'),
        },
      },
      'strict'
    );
    assert.equal(omoRes.action, 'deny');
    assert.ok(omoRes.findings.some((f) => f.id === 'test-skip'));
    assert.equal(omoRes.findings.some((f) => f.id === 'deleted-test-case'), false);

    // Copilot 1.0.78 edit toolArgs old_str / new_str
    const copilotEdit = evaluatePreTool(
      {
        cwd: dir,
        toolName: 'edit',
        toolArgs: {
          path: filePath,
          old_str: 'test("a", () => {});',
          new_str: `test${SKIP_TOKEN}("a", () => {});`,
        },
      },
      'strict'
    );
    assert.equal(copilotEdit.action, 'deny');
    assert.ok(copilotEdit.findings.some((f) => f.id === 'test-skip'));
    assert.equal(copilotEdit.findings.some((f) => f.id === 'deleted-test-case'), false);

    // Copilot 1.0.78 create toolArgs file_text
    const copilotCreate = evaluatePreTool(
      {
        cwd: dir,
        toolName: 'create',
        toolArgs: {
          path: filePath,
          file_text: `test${SKIP_TOKEN}("a", () => {});\n`,
        },
      },
      'strict'
    );
    assert.equal(copilotCreate.action, 'deny');
    assert.ok(copilotCreate.findings.some((f) => f.id === 'test-skip'));

    // Copilot 1.0.78 apply_patch raw string toolArgs
    const copilotPatch = evaluatePreTool(
      {
        cwd: dir,
        toolName: 'apply_patch',
        toolArgs: [
          '*** Begin Patch',
          '*** Update File: app.test.js',
          '@@',
          '-test(',
          `+test${SKIP_TOKEN}(`,
          '*** End Patch',
          '',
        ].join('\n'),
      },
      'strict'
    );
    assert.equal(copilotPatch.action, 'deny');
    assert.ok(copilotPatch.findings.some((f) => f.id === 'test-skip'));

    // OpenCode 1.19.6 edit camelCase oldString / newString
    const opencodeEdit = evaluatePreTool(
      {
        cwd: dir,
        tool_name: 'edit',
        tool_input: {
          filePath: filePath,
          oldString: 'test(',
          newString: `test${SKIP_TOKEN}(`,
        },
      },
      'strict'
    );
    assert.equal(opencodeEdit.action, 'deny');
    assert.ok(opencodeEdit.findings.some((f) => f.id === 'test-skip'));

    // Genuine test deletion still emits deleted-test-case
    const realDelete = evaluatePreTool(
      makeEdit(dir, filePath, 'test("a", () => {});', ''),
      'strict'
    );
    assert.equal(realDelete.action, 'deny');
    assert.ok(realDelete.findings.some((f) => f.id === 'deleted-test-case'));

    // Skipping one test while genuinely deleting another emits both
    const skipAndDelete = evaluatePreTool(
      makeEdit(
        dir,
        filePath,
        'test("a", () => {});\ntest("b", () => {});',
        `test${SKIP_TOKEN}("a", () => {});`
      ),
      'strict'
    );
    assert.equal(skipAndDelete.action, 'deny');
    assert.ok(skipAndDelete.findings.some((f) => f.id === 'test-skip'));
    assert.ok(skipAndDelete.findings.some((f) => f.id === 'deleted-test-case'));
  } finally {
    cleanupTempDir(dir);
  }
});
