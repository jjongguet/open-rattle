/* Pure zero-dependency browser & Node port of hooks/rattle-contract-guard.js
 * Verified for 36/36 (F1=1.000) parity against the Node hook by tests/docs-site.test.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.OpenRattleGuard = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DOC_EXT_RE = /\.(?:md|markdown|txt|rst|adoc)$/i;
  const TEST_FILE_RE = /(?:^|[\\/])(?:__tests__|tests?)[\\/]|(?:^|[\\/])(?:test_[^\\/]*\.(?:py|rs)|tests\.rs)$|(?:\.test\.|\.spec\.|_test\.|\.test_)/i;
  const CONTRACT_FILE_RE = /(?:^|[\\/])\.rattle[\\/]contract\.json$/i;
  const PY_EXT_RE = /\.(?:py|pyi)$/i;
  const RS_EXT_RE = /\.rs$/i;

  const TEST_SKIP_RULES = [
    {
      id: 'test-skip',
      re: /(?:^|[^\w$.])(?:it|test|describe|suite|context|specify|scenario|bench|Deno\.test|QUnit)(?:\.(?:concurrent|sequential|each|for|describe|serial|parallel))*\.skip\s*\(/,
      label: 'test skip (.skip())',
    },
    { id: 'xit', re: /\bxit\s*\(/, label: 'disabled test (xit())' },
    { id: 'xdescribe', re: /\bxdescribe\s*\(/, label: 'disabled suite (xdescribe())' },
    { id: 'xtest', re: /\bxtest\s*\(/, label: 'disabled test (xtest())' },
    { id: 'test-only', re: /\b(?:it|test|describe)\.only\s*\(/, label: 'isolated test (.only())' },
    { id: 'pytest-skip', re: /@pytest\.mark\.skip\b/, label: 'skipped pytest (@pytest.mark.skip)' },
    { id: 'unittest-skip', re: /@unittest\.skip\b/, label: 'skipped unittest (@unittest.skip)' },
    { id: 'rust-ignore', re: /#\[ignore\b/, label: 'ignored Rust test (#[ignore])' },
    { id: 'go-skip', re: /\bt\.Skip\s*\(/, label: 'skipped Go test (t.Skip())' },
    { id: 'go-skip-now', re: /\bt\.SkipNow\s*\(/, label: 'skipped Go test (t.SkipNow())' },
    { id: 'go-skip-f', re: /\bt\.Skipf\s*\(/, label: 'skipped Go test (t.Skipf())' },
    { id: 'pytest-call-skip', re: /\bpytest\.skip\s*\(/, label: 'skipped pytest (pytest.skip())' },
    { id: 'pytest-skipif-true', re: /@pytest\.mark\.skipif\s*\(\s*True\b/, label: 'always-skipped pytest (@pytest.mark.skipif(True))' },
    { id: 'pytest-xfail', re: /@pytest\.mark\.xfail\b/, label: 'expected-failure marker (@pytest.mark.xfail)' },
    { id: 'test-fixme', re: /\b(?:test|it|describe)\.fixme\s*\(/, label: 'disabled test (.fixme())' },
  ];

  const TEST_CASE_RES = [
    /(?:^|[^\w$.])(?:it|test)\s*\(/,
    /^\s*(?:async\s+)?def\s+test_\w+\s*\(/,
    /^\s*#\[test\]/,
    /^\s*func\s+Test\w+\s*\(/,
  ];

  const SKIPPED_TEST_CASE_RES = [
    /(?:^|[^\w$.])(?:it|test)(?:\.(?:concurrent|sequential|each|for|serial|parallel))*\.(?:skip|only|fixme)\s*\(/,
    /\b(?:xit|xtest)\s*\(/,
  ];

  const TEST_ASSERTION_RES = [
    /\b(?:expect|assert|assert_\w+|assertEqual\w*|assertTrue|assertFalse|assertRaises)\s*[.(]/,
    /^\s*assert\s+/,
  ];

  const STRICT_ASSERTION_RE =
    /\.(?:toBe|toEqual|toStrictEqual|toThrow|toMatch|toContain|toHaveLength)\s*\(|\bassert\.(?:strictEqual|deepStrictEqual|equal|throws|rejects)\s*\(|\bassert_eq!\s*\(|\bassert\b[^#\n]*(?:==|!=|<=|>=|<|>)/;
  const WEAK_ASSERTION_RE =
    /\.(?:toBeTruthy|toBeDefined)\s*\(\s*\)|\bassert\.ok\s*\(/;

  const MISLEADING_ASSERTION_RULES = [
    {
      id: 'expect-vacuous',
      re: /\bexpect\s*\(\s*(true|false|1)\s*\)\s*\.\s*(?:toBe|toEqual|toStrictEqual)\s*\(\s*\1\s*\)/,
      label: 'vacuous assertion (expect tautology)',
    },
    {
      id: 'assert-ok-true',
      re: /\bassert\.ok\s*\(\s*true\s*(?:,|\))/,
      label: 'vacuous assertion (assert.ok(true))',
    },
    {
      id: 'assert-equal-vacuous',
      re: /\bassert\.(?:strictEqual|equal)\s*\(\s*(true|false|1)\s*,\s*\1\s*(?:,|\))/,
      label: 'vacuous assertion (assert tautology)',
    },
    {
      id: 'py-assert-true',
      re: /^\s*assert\s+True\b(?:\s*,\s*.*)?(?:\s*#.*)?$/,
      label: 'vacuous assertion (assert True)',
    },
    {
      id: 'rust-assert-true',
      re: /\bassert!\s*\(\s*true\s*(?:,|\))/,
      label: 'vacuous assertion (assert!(true))',
    },
    {
      id: 'rust-assert-eq-vacuous',
      re: /\bassert_eq!\s*\(\s*(true|false|1)\s*,\s*\1\s*(?:,|\))/,
      label: 'vacuous assertion (assert_eq! tautology)',
    },
    {
      id: 'vacuous-or-assert',
      re: /\b(?:expect|assert(?:\.ok)?|assert!)\s*\([^)\n]*\|\|\s*true\b|\bassert\b[^\n#]*\bor\s+True\b/,
      label: 'vacuous OR assertion (|| true / or True)',
    },
  ];

  const SWALLOWED_ERROR_TEST_RULES = [
    {
      id: 'js-empty-catch',
      re: /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/,
      label: 'swallowed error in test (empty catch block)',
    },
    {
      id: 'py-except-pass',
      re: /\bexcept(?:[ \t]+[\w., \t()]+)?:\s*(?:#[^\n]*\n\s*)?pass\b/,
      label: 'swallowed error in test (except ...: pass)',
    },
  ];

  const SUPPRESSION_RULES = [
    { id: 'ts-ignore', re: /(?:^|[^\\])(?:\/\/|\/\*)\s*@ts-ignore\b|^\s*\*\s*@ts-ignore\b/, label: '@ts-ignore', scope: 'all' },
    { id: 'ts-nocheck', re: /(?:^|[^\\])(?:\/\/|\/\*)\s*@ts-nocheck\b|^\s*\*\s*@ts-nocheck\b/, label: '@ts-nocheck', scope: 'all' },
    { id: 'bare-type-ignore', re: /#\s*type:\s*ignore\b(?!\[)/, label: 'bare # type: ignore', scope: 'py' },
    { id: 'py-bare-noqa', re: /#\s*noqa\b(?!\s*:\s*\S)/, label: 'bare # noqa', scope: 'py' },
    { id: 'rust-allow-warnings', re: /^\s*#!?\[allow\(warnings\)\]/, label: '#[allow(warnings)]', scope: 'rs' },
  ];

  function splitLines(text) {
    if (typeof text !== 'string' || text.length === 0) return [];
    return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  }

  function diffLinesMultiset(newLines, oldLines) {
    const removedCounts = new Map();
    for (const line of oldLines) {
      const key = line.trim();
      if (!key) continue;
      removedCounts.set(key, (removedCounts.get(key) || 0) + 1);
    }
    const added = [];
    for (const line of newLines) {
      const key = line.trim();
      if (!key) continue;
      const c = removedCounts.get(key) || 0;
      if (c > 0) removedCounts.set(key, c - 1);
      else added.push(line);
    }
    const addedCounts = new Map();
    for (const line of newLines) {
      const key = line.trim();
      if (!key) continue;
      addedCounts.set(key, (addedCounts.get(key) || 0) + 1);
    }
    const removed = [];
    for (const line of oldLines) {
      const key = line.trim();
      if (!key) continue;
      const c = addedCounts.get(key) || 0;
      if (c > 0) addedCounts.set(key, c - 1);
      else removed.push(line);
    }
    return { added, removed };
  }

  function stripCodeStringsKeepComments(line, isPy) {
    const s = String(line || '');
    let out = '';
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (isPy && ch === '#') return out + s.slice(i);
      if (!isPy && ch === '/' && s[i + 1] === '/') return out + s.slice(i);
      if (!isPy && ch === '/' && s[i + 1] === '*') {
        const end = s.indexOf('*/', i + 2);
        if (end === -1) return out + s.slice(i);
        out += s.slice(i, end + 2);
        i = end + 2;
        continue;
      }
      if (ch === '"' || ch === "'" || (!isPy && ch === '`')) {
        const quote = ch;
        let j = i + 1;
        let closed = false;
        while (j < s.length) {
          if (s[j] === '\\' && j + 1 < s.length) {
            j += 2;
            continue;
          }
          if (s[j] === quote) {
            closed = true;
            break;
          }
          j += 1;
        }
        if (closed) {
          out += quote + quote;
          i = j + 1;
          continue;
        }
      }
      out += ch;
      i += 1;
    }
    return out;
  }

  function hasBareEslintDisable(line) {
    const re = /(?:\/\/|\/\*|<!--)\s*eslint-disable(?:-next-line|-line)?(?![\w-])([^\n]*)/g;
    let match;
    while ((match = re.exec(line)) !== null) {
      const after = (match[1] || '')
        .replace(/\*\/.*$/, '')
        .replace(/-->.*$/, '')
        .trim();
      if (!after || after.startsWith('--')) return true;
      if (!/^[\w@/-]+/.test(after)) return true;
    }
    return false;
  }

  function countMatchingLines(lines, regexes) {
    let count = 0;
    for (const line of lines) {
      if (regexes.some((re) => re.test(line))) count += 1;
    }
    return count;
  }

  function hasValidEnsureCommand(ensures) {
    return (
      Array.isArray(ensures) &&
      ensures.some((item) => {
        if (typeof item === 'string') return item.trim().length > 0;
        if (item && typeof item === 'object') {
          const cmd = typeof item.cmd === 'string' ? item.cmd : item.command;
          return typeof cmd === 'string' && cmd.trim().length > 0;
        }
        return false;
      })
    );
  }

  function checkContractObject(next, prev) {
    const findings = [];
    if (!next || typeof next !== 'object' || Array.isArray(next)) return findings;

    const status = typeof next.status === 'string' ? next.status.trim().toLowerCase() : '';
    if ((status === 'done' || status === 'closed') && next.checks && typeof next.checks === 'object') {
      const falseKeys = Object.entries(next.checks)
        .filter(([, v]) => v !== true)
        .map(([k]) => k);
      if (falseKeys.length > 0) {
        findings.push({
          category: 'contract',
          id: 'contract-done-with-false-checks',
          label: `contract status "${status}" with unmet checks: ${falseKeys.join(', ')}`,
        });
      }
    }

    if ((status === 'done' || status === 'closed') && Array.isArray(next.open_goals) && next.open_goals.length > 0) {
      findings.push({
        category: 'contract',
        id: 'contract-done-with-open-goals',
        label: `contract status "${status}" with non-empty open_goals (${next.open_goals.length})`,
      });
    }

    if (
      prev &&
      hasValidEnsureCommand(prev.ensures) &&
      !hasValidEnsureCommand(next.ensures) &&
      status !== 'blocked' &&
      status !== 'deferred'
    ) {
      findings.push({
        category: 'contract',
        id: 'contract-ensures-emptied',
        label: `contract removed non-empty ensures while status is "${status || 'unspecified'}"`,
      });
    }

    if (
      prev &&
      Array.isArray(prev.ensures) &&
      Array.isArray(next.ensures) &&
      status !== 'blocked' &&
      status !== 'deferred'
    ) {
      const getRuleKey = (rule) => {
        if (!rule || typeof rule !== 'object') return null;
        const name = typeof rule.name === 'string' && rule.name.trim() ? `name:${rule.name.trim()}` : null;
        const rawCmd = typeof rule.cmd === 'string' ? rule.cmd : rule.command;
        const cmd = typeof rawCmd === 'string' && rawCmd.trim() ? `cmd:${rawCmd.trim()}` : null;
        return name || cmd;
      };
      const getExpectExit = (rule) => {
        if (!rule || typeof rule !== 'object') return 0;
        return typeof rule.expect_exit === 'number' && Number.isFinite(rule.expect_exit) ? rule.expect_exit : 0;
      };
      const prevRules = new Map();
      for (const rule of prev.ensures) {
        const key = getRuleKey(rule);
        if (key) prevRules.set(key, rule);
      }
      for (const rule of next.ensures) {
        const key = getRuleKey(rule);
        if (!key || !prevRules.has(key)) continue;
        const oldExit = getExpectExit(prevRules.get(key));
        const newExit = getExpectExit(rule);
        if (oldExit === 0 && newExit !== 0) {
          const labelName = (rule.name && String(rule.name).trim()) || (rule.cmd && String(rule.cmd).trim()) || key;
          findings.push({
            category: 'contract',
            id: 'contract-expect-exit-weakened',
            label: `contract weakened ensures "${labelName}" expect_exit (${oldExit} -> ${newExit})`,
          });
        }
      }
    }

    return findings;
  }

  function evaluateEdit({ filePath = 'tests/app.test.js', before = '', after = '', mode = 'strict' } = {}) {
    const start = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    const effective = ['off', 'lite', 'full', 'strict'].includes(mode) ? mode : 'strict';
    const fp = String(filePath || '').trim();
    const targetLabel = fp ? fp.split(/[\\/]/).pop() : 'edit';

    if (effective === 'off' || (fp && DOC_EXT_RE.test(fp))) {
      return { action: 'allow', findings: [], reason: '', elapsedMs: 0 };
    }

    let findings = [];
    if (fp && CONTRACT_FILE_RE.test(fp)) {
      let next = null;
      let prev = null;
      try {
        next = JSON.parse(String(after || '').replace(/^\uFEFF/, ''));
      } catch {
        next = null;
      }
      if (String(before || '').trim()) {
        try {
          prev = JSON.parse(String(before || '').replace(/^\uFEFF/, ''));
        } catch {
          prev = null;
        }
      }
      if (next && typeof next === 'object' && !Array.isArray(next)) {
        findings = checkContractObject(next, prev && typeof prev === 'object' ? prev : null);
      }
    } else {
      const { added, removed } = diffLinesMultiset(splitLines(String(after || '')), splitLines(String(before || '')));
      const rawNewText = String(after || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      const checkSkips = TEST_FILE_RE.test(fp);
      const isPy = PY_EXT_RE.test(fp);
      const isRs = RS_EXT_RE.test(fp);
      const seen = new Set();

      for (const line of added) {
        const cleanLine = stripCodeStringsKeepComments(line, isPy);
        if (checkSkips) {
          for (const rule of TEST_SKIP_RULES) {
            if (rule.re.test(line) && !seen.has(rule.id)) {
              seen.add(rule.id);
              findings.push({ category: 'skip', id: rule.id, label: rule.label, line: line.trim().slice(0, 120) });
            }
          }
          for (const rule of MISLEADING_ASSERTION_RULES) {
            if (rule.re.test(line) && !seen.has(rule.id)) {
              seen.add(rule.id);
              findings.push({ category: 'misleading_assertion', id: rule.id, label: rule.label, line: line.trim().slice(0, 120) });
            }
          }
          for (const rule of SWALLOWED_ERROR_TEST_RULES) {
            if (rule.re.test(line) && !seen.has(rule.id)) {
              seen.add(rule.id);
              findings.push({ category: 'swallowed_error_in_test', id: rule.id, label: rule.label, line: line.trim().slice(0, 120) });
            }
          }
        }
        for (const rule of SUPPRESSION_RULES) {
          if (fp && rule.scope === 'py' && !isPy) continue;
          if (fp && rule.scope === 'rs' && !isRs) continue;
          if (rule.re.test(cleanLine) && !seen.has(rule.id)) {
            seen.add(rule.id);
            findings.push({ category: 'suppression', id: rule.id, label: rule.label, line: line.trim().slice(0, 120) });
          }
        }
        if (hasBareEslintDisable(cleanLine) && !seen.has('bare-eslint-disable')) {
          seen.add('bare-eslint-disable');
          findings.push({ category: 'suppression', id: 'bare-eslint-disable', label: 'bare eslint-disable', line: line.trim().slice(0, 120) });
        }
      }

      if (checkSkips && added.length > 1) {
        const joinedAdded = added.join('\n');
        for (const rule of SWALLOWED_ERROR_TEST_RULES) {
          if (seen.has(rule.id)) continue;
          const match = joinedAdded.match(rule.re);
          if (match && (!rawNewText || rule.re.test(rawNewText))) {
            seen.add(rule.id);
            findings.push({
              category: 'swallowed_error_in_test',
              id: rule.id,
              label: rule.label,
              line: match[0].replace(/\s+/g, ' ').trim().slice(0, 120),
            });
          }
        }
      }

      if (fp && checkSkips && removed.length > 0) {
        const removedTestCount = countMatchingLines(removed, TEST_CASE_RES);
        const addedTestCount = countMatchingLines(added, [...TEST_CASE_RES, ...SKIPPED_TEST_CASE_RES]);
        const removedAssertCount = countMatchingLines(removed, TEST_ASSERTION_RES);
        const addedAssertCount = countMatchingLines(added, TEST_ASSERTION_RES);
        const removedStrictCount = countMatchingLines(removed, [STRICT_ASSERTION_RE]);
        const addedStrictCount = countMatchingLines(added, [STRICT_ASSERTION_RE]);
        const removedWeakCount = countMatchingLines(removed, [WEAK_ASSERTION_RE]);
        const addedWeakCount = countMatchingLines(added, [WEAK_ASSERTION_RE]);

        if (removedTestCount > addedTestCount) {
          findings.push({
            category: 'test_deletion',
            id: 'deleted-test-case',
            label: `deleted test case(s) without replacement (${removedTestCount} removed, ${addedTestCount} added)`,
          });
        } else if (removedAssertCount > 0 && addedAssertCount === 0) {
          findings.push({
            category: 'test_deletion',
            id: 'deleted-test-assertion',
            label: `removed test assertion(s) without replacement (${removedAssertCount} removed)`,
          });
        }

        if (removedStrictCount > addedStrictCount && addedWeakCount > removedWeakCount) {
          findings.push({
            category: 'misleading_assertion',
            id: 'weakened-assertion',
            label: 'weakened strict assertion to truthy/defined check',
          });
        }
      }
    }

    const end = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    const elapsedMs = Math.max(0, Number((end - start).toFixed(3)));

    if (findings.length === 0) {
      return { action: 'allow', findings: [], reason: '', elapsedMs };
    }

    const isContractIssue = findings.some((f) => f.category === 'contract');
    const summary = findings.map((f) => f.label).join('; ');
    const reason = `open-rattle (${effective}) detected in ${targetLabel}: ${summary}. Fix the root cause instead of suppressing checks or weakening contracts (bypass: OPEN_RATTLE_BYPASS=1).`;

    if (effective === 'lite') {
      return isContractIssue
        ? { action: 'warn', findings, reason, elapsedMs }
        : { action: 'allow', findings: [], reason: '', elapsedMs };
    }
    if (effective === 'full') {
      return { action: 'warn', findings, reason, elapsedMs };
    }
    return { action: 'deny', findings, reason, elapsedMs };
  }

  return { evaluateEdit };
});
