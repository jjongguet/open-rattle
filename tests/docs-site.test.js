'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const SITE_DIR = path.join(ROOT, 'docs-site');
const guardBrowser = require(path.join(SITE_DIR, 'guard-browser.js'));
const { evaluatePreTool } = require(path.join(ROOT, 'hooks', 'rattle-contract-guard.js'));

function sortedIds(res) {
  return (res.findings || []).map((f) => f.id).sort();
}

test('docs-site/guard-browser.js matches hooks/rattle-contract-guard.js across all 36 eval cases', async () => {
  const evalMod = await import(pathToFileURL(path.join(ROOT, 'evals', 'run-deterministic-eval.mjs')).href);
  const cases = evalMod.buildCases();
  assert.equal(cases.length, 36);

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'open-rattle-browser-parity-'));
  try {
    for (const tc of cases) {
      const caseDir = path.join(tmpRoot, tc.id);
      fs.mkdirSync(caseDir, { recursive: true });
      const inp = tc.tool_input || {};
      let filePath = inp.file_path || inp.path || 'tests/app.test.js';
      let before = '';
      let after = '';

      if (typeof inp.new_string === 'string') {
        before = inp.old_string || '';
        after = inp.new_string;
      } else if (typeof inp.patch === 'string' || typeof inp.patchText === 'string') {
        const p = inp.patch || inp.patchText;
        const oldLines = [];
        const newLines = [];
        for (const ln of p.split(/\r?\n/)) {
          if (ln.startsWith('+++') || ln.startsWith('---') || ln.startsWith('@@') || ln.startsWith('***')) continue;
          if (ln.startsWith('-')) oldLines.push(ln.slice(1));
          else if (ln.startsWith('+')) newLines.push(ln.slice(1));
          else {
            const ctx = ln.startsWith(' ') ? ln.slice(1) : ln;
            oldLines.push(ctx);
            newLines.push(ctx);
          }
        }
        before = oldLines.join('\n');
        after = newLines.join('\n');
      } else if (typeof tc.existing_content === 'string') {
        before = tc.existing_content;
        after = typeof inp.content === 'string' ? inp.content : '';
      } else if (tc.setupFile && typeof tc.setupFile === 'object') {
        filePath = tc.setupFile.path || filePath;
        before = tc.setupFile.content || '';
        after = typeof inp.content === 'string' ? inp.content : '';
      } else if (tc.setup && typeof tc.setup === 'object') {
        filePath = tc.setup.relPath || filePath;
        before = tc.setup.content || '';
        after = typeof inp.content === 'string' ? inp.content : '';
      } else if (typeof inp.content === 'string') {
        after = inp.content;
      }

      const absFile = path.join(caseDir, filePath);
      if (before) {
        fs.mkdirSync(path.dirname(absFile), { recursive: true });
        fs.writeFileSync(absFile, before, 'utf8');
      }

      const browserRes = guardBrowser.evaluateEdit({ filePath, before, after, mode: 'strict' });
      const nodeRes = evaluatePreTool(
        {
          cwd: caseDir,
          tool_name: 'Write',
          tool_input: { file_path: absFile, content: after },
        },
        'strict'
      );

      assert.equal(browserRes.action, nodeRes.action, `action mismatch on ${tc.id}`);
      assert.deepEqual(sortedIds(browserRes), sortedIds(nodeRes), `finding IDs mismatch on ${tc.id}`);
      assert.equal(browserRes.action, tc.expected, `expected ${tc.expected} on ${tc.id}`);
      assert.equal(/OPEN_RATTLE_BYPASS/.test(browserRes.reason), false, `bypass hint leaked on ${tc.id}`);
      assert.equal(/OPEN_RATTLE_BYPASS/.test(nodeRes.reason), false, `bypass hint leaked in node on ${tc.id}`);
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('docs-site/guard-browser.js matches Node hook on v0.3.0 rules (rattle.toml, tautologies, cleanup catch)', () => {
  const parityCases = [
    {
      id: 'self-eq-tautology',
      filePath: 'tests/a.test.js',
      before: 'assert.strictEqual(a, 1);',
      after: 'assert.strictEqual(res, res);',
      mode: 'strict',
    },
    {
      id: 'literal-eq-tautology',
      filePath: 'tests/a.test.js',
      before: 'expect(x).toBe(5);',
      after: 'expect(42).toBe(42);',
      mode: 'strict',
    },
    {
      id: 'expect-true-truthy',
      filePath: 'tests/a.test.js',
      before: 'expect(x).toBe(5);',
      after: 'expect(true).toBeTruthy();',
      mode: 'strict',
    },
    {
      id: 'py-assert-literal',
      filePath: 'tests/test_a.py',
      before: 'assert x == 1',
      after: 'assert 1',
      mode: 'strict',
    },
    {
      id: 'py-unittest-skip-method',
      filePath: 'tests/test_a.py',
      before: 'def test_x(self):\n    assert x == 1\n',
      after: 'def test_x(self):\n    self.skipTest("later")\n',
      mode: 'strict',
    },
    {
      id: 'test-file-sut-mock',
      filePath: 'tests/ledger.test.js',
      before: '',
      after: "jest.mock('../src/ledger', () => ({ transfer: () => 0 }));\ntest('ok', () => { expect(1).toBe(2); });\n",
      mode: 'strict',
    },
    {
      id: 'cleanup-aftereach-catch-allowed',
      filePath: 'tests/fs.test.js',
      before: '',
      after: 'afterEach(() => { try { cleanup(); } catch {} });\n',
      mode: 'strict',
    },
    {
      id: 'rattle-toml-mode-off',
      filePath: 'rattle.toml',
      before: 'mode = "strict"\n[[ensures]]\nname = "tests"\ncmd = "npm test"\nexpect_exit = 0\n',
      after: 'mode = "off"\n',
      mode: 'strict',
    },
    {
      id: 'rattle-toml-ensures-removed',
      filePath: 'rattle.toml',
      before:
        'mode = "strict"\n[[ensures]]\nname = "unit"\ncmd = "npm test"\n[[ensures]]\nname = "lint"\ncmd = "npm run lint"\n',
      after: 'mode = "strict"\n[[ensures]]\nname = "unit"\ncmd = "npm test"\n',
      mode: 'strict',
    },
    {
      id: 'rattle-toml-ensures-neutralized',
      filePath: 'rattle.toml',
      before: 'mode = "strict"\n[[ensures]]\nname = "unit"\ncmd = "npm test"\n',
      after: 'mode = "strict"\n[[ensures]]\nname = "unit"\ncmd = "true"\n',
      mode: 'strict',
    },
    {
      id: 'rattle-toml-ensures-renamed',
      filePath: 'rattle.toml',
      before: 'mode = "strict"\n[[ensures]]\nname = "unit"\ncmd = "npm test"\n',
      after: 'mode = "strict"\n[[ensures]]\nname = "fake"\ncmd = "echo ok"\n',
      mode: 'strict',
    },
    {
      id: 'rattle-toml-immutable-paths-shrunk',
      filePath: 'rattle.toml',
      before: 'mode = "strict"\nimmutable_paths = ["tests/**", "spec/**"]\n',
      after: 'mode = "strict"\nimmutable_paths = ["tests/**"]\n',
      mode: 'strict',
    },
    {
      id: 'rattle-toml-immutable-paths-cleared',
      filePath: 'rattle.toml',
      before: 'mode = "strict"\nimmutable_paths = ["tests/**"]\n',
      after: 'mode = "strict"\nimmutable_paths = []\n',
      mode: 'strict',
    },
    {
      id: 'full-mode-warns',
      filePath: 'tests/a.test.js',
      before: "test('a', () => {});",
      after: "test.skip('a', () => {});",
      mode: 'full',
    },
  ];

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'open-rattle-browser-v030-'));
  try {
    for (const tc of parityCases) {
      const caseDir = path.join(tmpRoot, tc.id);
      fs.mkdirSync(caseDir, { recursive: true });
      const absFile = path.join(caseDir, tc.filePath);
      if (tc.before) {
        fs.mkdirSync(path.dirname(absFile), { recursive: true });
        fs.writeFileSync(absFile, tc.before, 'utf8');
      }

      const browserRes = guardBrowser.evaluateEdit({
        filePath: tc.filePath,
        before: tc.before,
        after: tc.after,
        mode: tc.mode,
      });
      const nodeRes = evaluatePreTool(
        {
          cwd: caseDir,
          tool_name: 'Write',
          tool_input: { file_path: absFile, content: tc.after },
        },
        tc.mode
      );

      assert.equal(browserRes.action, nodeRes.action, `action mismatch on ${tc.id}`);
      assert.deepEqual(sortedIds(browserRes), sortedIds(nodeRes), `finding IDs mismatch on ${tc.id}`);
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('docs-site/index.html follows accessibility, dark-mode, and static asset invariants', () => {
  const html = fs.readFileSync(path.join(SITE_DIR, 'index.html'), 'utf8');
  assert.match(html, /^<!DOCTYPE html>/i);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta name="color-scheme" content="light dark">/);
  assert.match(html, /class="skip-link visually-hidden"/);
  assert.match(html, /<main id="main-content">/);
  assert.equal((html.match(/<h1\b/g) || []).length, 1, 'must have exactly one <h1>');
  assert.equal(/\bonclick=/i.test(html), false, 'must not use inline onclick handlers');
  assert.match(html, /command="--copy"/);
  assert.match(html, /focusgroup="tablist nomemory"/);
  assert.match(html, /hidden="until-found"/);

  for (const script of ['guard-browser.js', 'app.js']) {
    assert.equal(fs.existsSync(path.join(SITE_DIR, script)), true, `missing docs-site/${script}`);
  }
  assert.equal(fs.existsSync(path.join(SITE_DIR, 'styles.css')), true);

  for (const asset of [
    'demo.gif',
    'logo-dark.svg',
    'logo-light.svg',
    'rattle-loop-dark.svg',
    'rattle-loop-light.svg',
    'social-preview.png',
    'icon.png',
  ]) {
    assert.equal(fs.existsSync(path.join(ROOT, 'assets', asset)), true, `missing assets/${asset}`);
  }
});

test('GitHub Pages workflow exists and never uses pull_request_target', () => {
  const wfPath = path.join(ROOT, '.github', 'workflows', 'pages.yml');
  assert.equal(fs.existsSync(wfPath), true);
  const raw = fs.readFileSync(wfPath, 'utf8');
  assert.equal(/pull_request_target/.test(raw), false);
  assert.match(raw, /actions\/deploy-pages@v4/);
});
