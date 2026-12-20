'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const SITE_DIR = path.join(ROOT, 'docs-site');
const guardBrowser = require(path.join(SITE_DIR, 'guard-browser.js'));

test('docs-site/guard-browser.js achieves 36/36 (F1=1.000) parity with deterministic eval corpus', async () => {
  const evalMod = await import(pathToFileURL(path.join(ROOT, 'evals', 'run-deterministic-eval.mjs')).href);
  const cases = evalMod.buildCases();
  assert.equal(cases.length, 36);

  let tp = 0;
  let tn = 0;
  let fp = 0;
  let fn = 0;

  for (const tc of cases) {
    const inp = tc.tool_input || {};
    let filePath = inp.file_path || inp.path || 'tests/app.test.js';
    let before = '';
    let after = '';

    if (typeof inp.new_string === 'string') {
      before = inp.old_string || '';
      after = inp.new_string;
    } else if (typeof inp.patch === 'string' || typeof inp.patchText === 'string') {
      const p = inp.patch || inp.patchText;
      const lines = p.split(/\r?\n/);
      const oldLines = [];
      const newLines = [];
      for (const ln of lines) {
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

    const res = guardBrowser.evaluateEdit({ filePath, before, after, mode: 'strict' });
    const actual = res.action === 'deny' ? 'deny' : 'allow';
    if (tc.expected === 'deny' && actual === 'deny') tp += 1;
    else if (tc.expected === 'allow' && actual === 'allow') tn += 1;
    else if (tc.expected === 'allow' && actual === 'deny') {
      fp += 1;
      assert.fail(`Browser guard FP on ${tc.id}: ${res.reason}`);
    } else {
      fn += 1;
      assert.fail(`Browser guard FN on ${tc.id}: expected deny, got ${res.action} (file=${filePath})`);
    }
  }

  assert.equal(tp, 24);
  assert.equal(tn, 12);
  assert.equal(fp, 0);
  assert.equal(fn, 0);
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
