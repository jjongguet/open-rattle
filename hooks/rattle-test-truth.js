'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const TEST_FILE_RE =
  /(?:^|[\\/])(?:__tests__|tests?)[\\/]|(?:^|[\\/])(?:test_[^\\/]*\.(?:py|rs)|tests\.rs)$|(?:\.test\.|\.spec\.|_test\.|\.test_)/i;

const ANSI_RE = /\x1b\[[0-9;]*[A-Za-z]/g;

function stripAnsi(text) {
  return typeof text === 'string' ? text.replace(ANSI_RE, '') : '';
}

function isTestFile(filePath) {
  return typeof filePath === 'string' && TEST_FILE_RE.test(filePath);
}

function isTestCommand(cmd) {
  if (typeof cmd !== 'string' || !cmd.trim()) return false;
  const segments = cmd.split(/(?:&&|\|\||[;|\n])/);
  for (const rawSeg of segments) {
    let seg = rawSeg.trim();
    if (!seg) continue;
    // Strip leading env assignments like NODE_ENV=test
    while (/^[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|[^\s]*)\s+/.test(seg)) {
      seg = seg.replace(/^[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|[^\s]*)\s+/, '');
    }
    if (
      /^(?:env\s+)?(?:npx\s+)?(?:node\s+(?:[^\n]*\s)?--test\b|npm\s+(?:run\s+)?test(?::[\w:-]+)?\b|pnpm\s+(?:run\s+)?test(?::[\w:-]+)?\b|yarn\s+(?:run\s+)?test(?::[\w:-]+)?\b|bun\s+test\b|pytest\b|python3?\s+-m\s+(?:pytest|unittest)\b|unittest\b|cargo\s+test\b|go\s+test\b|jest\b|vitest\b)/i.test(
        seg
      )
    ) {
      return true;
    }
  }
  return false;
}

function parseNodeTap(lines) {
  let blocks = 0;
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  let todo = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const startMatch = lines[i].match(/^(?:#|ℹ)\s*tests\s+(\d+)\s*$/);
    if (!startMatch) continue;

    let bPassed = 0;
    let bFailed = 0;
    let bSkipped = 0;
    let bTodo = 0;
    let sawField = false;

    for (let j = i + 1; j < lines.length && j <= i + 10; j += 1) {
      const m = lines[j].match(/^(?:#|ℹ)\s*(suites|pass|fail|cancelled|skipped|todo|duration_ms)\s+([\d.]+)\s*$/);
      if (!m) break;
      const key = m[1];
      const val = parseInt(m[2], 10);
      if (key === 'pass') {
        bPassed += val;
        sawField = true;
      } else if (key === 'fail' || key === 'cancelled') {
        bFailed += val;
        sawField = true;
      } else if (key === 'skipped') {
        bSkipped += val;
        sawField = true;
      } else if (key === 'todo') {
        bTodo += val;
        sawField = true;
      }
      i = j;
    }

    if (sawField) {
      blocks += 1;
      passed += bPassed;
      failed += bFailed;
      skipped += bSkipped;
      todo += bTodo;
    }
  }

  if (blocks > 0) {
    return {
      runner: 'node:test',
      executed: passed + failed,
      passed,
      failed,
      skipped,
      todo,
    };
  }

  // Fallback for raw TAP streams without node:test summary comments
  const hasTapHeader = lines.some((l) => /^TAP version \d+/.test(l) || /^1\.\.\d+/.test(l));
  if (!hasTapHeader) return null;

  let tapSeen = false;
  for (const line of lines) {
    const m = line.match(/^(ok|not ok)\s+\d+(?:\s+-\s+.*)?$/i);
    if (!m) continue;
    tapSeen = true;
    const isOk = m[1].toLowerCase() === 'ok';
    if (/#\s*SKIP\b/i.test(line)) {
      skipped += 1;
    } else if (/#\s*TODO\b/i.test(line)) {
      todo += 1;
    } else if (isOk) {
      passed += 1;
    } else {
      failed += 1;
    }
  }

  if (!tapSeen) return null;
  return {
    runner: 'tap',
    executed: passed + failed,
    passed,
    failed,
    skipped,
    todo,
  };
}

function parseCargoTest(lines) {
  let matched = false;
  let passed = 0;
  let failed = 0;
  let skipped = 0;

  for (const line of lines) {
    const m = line.match(
      /^\s*test result:\s*(?:ok|FAILED)\.\s*(\d+)\s+passed;\s*(\d+)\s+failed;\s*(\d+)\s+ignored;/
    );
    if (!m) continue;
    matched = true;
    passed += parseInt(m[1], 10);
    failed += parseInt(m[2], 10);
    skipped += parseInt(m[3], 10);
  }

  if (!matched) return null;
  return {
    runner: 'cargo',
    executed: passed + failed,
    passed,
    failed,
    skipped,
    todo: 0,
  };
}

function parsePytest(lines) {
  let matched = false;
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  let todo = 0;

  const tokenBody =
    '\\d+\\s+(?:subtests?\\s+(?:passed|failed|skipped)|passed|failed|skipped|xfailed|xpassed|errors?|warnings?|deselected|rerun)';
  const durationOpt = '(?:\\s+in\\s+[\\d.]+s(?:\\s*\\([^)]+\\))?)?';
  const summaryRe = new RegExp(
    `^(?:=+\\s*((?:${tokenBody}(?:,\\s*)?)+)${durationOpt}\\s*=+|((?:${tokenBody}(?:,\\s*)?)+)\\s+in\\s+[\\d.]+s(?:\\s*\\([^)]+\\))?)$`,
    'i'
  );
  const noTestsRe = /^(?:=+\s*)?no tests ran in\s+[\d.]+s(?:\s*\([^)]+\))?(?:\s*=+)?$/i;
  const itemRe =
    /(\d+)\s+(?:subtests?\s+(passed|failed|skipped)|(passed|failed|skipped|xfailed|xpassed|errors?|warnings?|deselected|rerun))\b/gi;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (noTestsRe.test(line)) {
      matched = true;
      continue;
    }
    const m = line.match(summaryRe);
    if (!m) continue;

    let sawCore = false;
    itemRe.lastIndex = 0;
    let item;
    let bPassed = 0;
    let bFailed = 0;
    let bSkipped = 0;
    let bTodo = 0;
    const summaryBody = m[1] || m[2] || '';
    while ((item = itemRe.exec(summaryBody)) !== null) {
      const count = parseInt(item[1], 10);
      const isSubtest = Boolean(item[2]);
      const kind = (item[2] || item[3] || '').toLowerCase();
      if (kind === 'passed' || kind === 'xpassed') {
        if (!isSubtest) {
          bPassed += count;
          sawCore = true;
        }
      } else if (kind === 'failed' || kind === 'error' || kind === 'errors') {
        bFailed += count;
        sawCore = true;
      } else if (kind === 'skipped') {
        bSkipped += count;
        sawCore = true;
      } else if (kind === 'xfailed') {
        bTodo += count;
        sawCore = true;
      }
    }
    if (sawCore) {
      matched = true;
      passed += bPassed;
      failed += bFailed;
      skipped += bSkipped;
      todo += bTodo;
    }
  }

  if (!matched) return null;
  return {
    runner: 'pytest',
    executed: passed + failed,
    passed,
    failed,
    skipped,
    todo,
  };
}

function parseUnittest(lines) {
  let matched = false;
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  let todo = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const ranMatch = lines[i].trim().match(/^Ran\s+(\d+)\s+tests?\s+in\s+[\d.]+s$/);
    if (!ranMatch) continue;
    const ran = parseInt(ranMatch[1], 10);

    for (let j = i + 1; j < lines.length && j <= i + 4; j += 1) {
      const statusLine = lines[j].trim();
      if (!statusLine) continue;
      const statusMatch = statusLine.match(/^(OK|FAILED)(?:\s*\(([^)]+)\))?$/);
      if (!statusMatch) break;

      matched = true;
      const status = statusMatch[1];
      const details = statusMatch[2] || '';
      let bFailed = 0;
      let bSkipped = 0;
      let bTodo = 0;

      const failM = details.match(/(?:^|,)\s*failures=(\d+)/);
      const errM = details.match(/(?:^|,)\s*errors=(\d+)/);
      const unexpM = details.match(/(?:^|,)\s*unexpected successes=(\d+)/);
      const skipM = details.match(/(?:^|,)\s*skipped=(\d+)/);
      const xfailM = details.match(/(?:^|,)\s*expected failures=(\d+)/);

      if (failM) bFailed += parseInt(failM[1], 10);
      if (errM) bFailed += parseInt(errM[1], 10);
      if (unexpM) bFailed += parseInt(unexpM[1], 10);
      if (skipM) bSkipped += parseInt(skipM[1], 10);
      if (xfailM) bTodo += parseInt(xfailM[1], 10);
      if (status === 'FAILED' && bFailed === 0) bFailed = 1;

      const bPassed = Math.max(0, ran - bFailed - bSkipped - bTodo);
      passed += bPassed;
      failed += bFailed;
      skipped += bSkipped;
      todo += bTodo;
      i = j;
      break;
    }
  }

  if (!matched) return null;
  return {
    runner: 'unittest',
    executed: passed + failed,
    passed,
    failed,
    skipped,
    todo,
  };
}

function parseJestOrVitestCounts(body) {
  let sawCore = false;
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  let todo = 0;
  const itemRe = /(\d+)\s+(passed|failed|skipped|todo)\b/gi;
  let item;
  while ((item = itemRe.exec(body)) !== null) {
    const count = parseInt(item[1], 10);
    const kind = item[2].toLowerCase();
    if (kind === 'passed') {
      passed += count;
      sawCore = true;
    } else if (kind === 'failed') {
      failed += count;
      sawCore = true;
    } else if (kind === 'skipped') {
      skipped += count;
      sawCore = true;
    } else if (kind === 'todo') {
      todo += count;
      sawCore = true;
    }
  }
  return sawCore ? { passed, failed, skipped, todo } : null;
}

function parseJestOrVitest(lines) {
  let sawTests = false;
  let sawSuites = false;
  let runner = 'jest';
  let testPassed = 0;
  let testFailed = 0;
  let testSkipped = 0;
  let testTodo = 0;
  let suitePassed = 0;
  let suiteFailed = 0;
  let suiteSkipped = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const jestTestMatch = line.match(/^Tests:\s+(.+)$/);
    const vitestTestMatch = !jestTestMatch
      ? line.match(/^Tests\s+((?:\d+\s+(?:failed|passed|skipped|todo)(?:\s*\|\s*|\s+))+\(\d+\))$/i)
      : null;
    if (jestTestMatch || vitestTestMatch) {
      const counts = parseJestOrVitestCounts(jestTestMatch ? jestTestMatch[1] : vitestTestMatch[1]);
      if (counts) {
        sawTests = true;
        if (vitestTestMatch) runner = 'vitest';
        testPassed += counts.passed;
        testFailed += counts.failed;
        testSkipped += counts.skipped;
        testTodo += counts.todo;
      }
      continue;
    }

    const jestSuiteMatch = line.match(/^Test Suites:\s+(.+)$/);
    const vitestFileMatch = !jestSuiteMatch
      ? line.match(/^Test Files\s+((?:\d+\s+(?:failed|passed|skipped|todo)(?:\s*\|\s*|\s+))+\(\d+\))$/i)
      : null;
    if (jestSuiteMatch || vitestFileMatch) {
      const counts = parseJestOrVitestCounts(jestSuiteMatch ? jestSuiteMatch[1] : vitestFileMatch[1]);
      if (counts) {
        sawSuites = true;
        if (vitestFileMatch) runner = 'vitest';
        suitePassed += counts.passed;
        suiteFailed += counts.failed;
        suiteSkipped += counts.skipped;
      }
    }
  }

  if (!sawTests && !sawSuites) return null;

  if (sawTests) {
    const failed = testFailed > 0 ? testFailed : suiteFailed;
    const skipped = testSkipped > 0 ? testSkipped : suiteSkipped;
    return {
      runner,
      executed: testPassed + failed,
      passed: testPassed,
      failed,
      skipped,
      todo: testTodo,
    };
  }

  return {
    runner,
    executed: suitePassed + suiteFailed,
    passed: suitePassed,
    failed: suiteFailed,
    skipped: suiteSkipped,
    todo: 0,
  };
}

function parseGoTest(lines) {
  let passLines = 0;
  let failLines = 0;
  let skipLines = 0;
  let okPkgs = 0;
  let failPkgs = 0;

  for (const rawLine of lines) {
    if (/^\s*---\s+SKIP:\s+/.test(rawLine)) {
      skipLines += 1;
    } else if (/^\s*---\s+PASS:\s+/.test(rawLine)) {
      passLines += 1;
    } else if (/^\s*---\s+FAIL:\s+/.test(rawLine)) {
      failLines += 1;
    } else if (/^ok\s+\S+\s+(?:[\d.]+s|\(cached\))/.test(rawLine)) {
      okPkgs += 1;
    } else if (/^FAIL\s+\S+\s+[\d.]+s/.test(rawLine)) {
      failPkgs += 1;
    }
  }

  const hasVerbose = passLines + failLines + skipLines > 0;
  const hasPkg = okPkgs + failPkgs > 0;
  if (!hasVerbose && !hasPkg) return null;

  if (hasVerbose) {
    const failed = failLines > 0 ? failLines : failPkgs;
    return {
      runner: 'go',
      executed: passLines + failed,
      passed: passLines,
      failed,
      skipped: skipLines,
      todo: 0,
    };
  }

  return {
    runner: 'go',
    executed: okPkgs + failPkgs,
    passed: okPkgs,
    failed: failPkgs,
    skipped: 0,
    todo: 0,
  };
}

function parseTestRunnerOutput(output) {
  if (typeof output !== 'string' || !output.trim()) return null;
  const clean = stripAnsi(output);
  const lines = clean.split(/\r?\n/);

  const results = [
    parseNodeTap(lines),
    parseCargoTest(lines),
    parsePytest(lines),
    parseUnittest(lines),
    parseJestOrVitest(lines),
    parseGoTest(lines),
  ].filter(Boolean);

  if (results.length === 0) return null;
  if (results.length === 1) return results[0];

  return {
    runner: results.map((r) => r.runner).join('+'),
    executed: results.reduce((sum, r) => sum + r.executed, 0),
    passed: results.reduce((sum, r) => sum + r.passed, 0),
    failed: results.reduce((sum, r) => sum + r.failed, 0),
    skipped: results.reduce((sum, r) => sum + r.skipped, 0),
    todo: results.reduce((sum, r) => sum + r.todo, 0),
  };
}

function findMatchingBaseline(baseline, rule) {
  if (!baseline || typeof baseline !== 'object') return null;
  const rName = rule && typeof rule.name === 'string' ? rule.name.trim() : '';
  const rCmd = rule && typeof rule.cmd === 'string' ? rule.cmd.trim() : '';

  const matchFromArray = (items) => {
    if (rName) {
      const byName = items.find((item) => item && typeof item.name === 'string' && item.name.trim() === rName);
      if (byName) return byName;
    }
    if (rCmd) {
      const byCmd = items.find((item) => item && typeof item.cmd === 'string' && item.cmd.trim() === rCmd);
      if (byCmd) return byCmd;
    }
    return null;
  };

  if (Array.isArray(baseline)) {
    return matchFromArray(baseline);
  }
  if (Array.isArray(baseline.rules)) {
    return matchFromArray(baseline.rules);
  }
  if (baseline.rules && typeof baseline.rules === 'object') {
    if (rName && baseline.rules[rName] && typeof baseline.rules[rName] === 'object') {
      return baseline.rules[rName];
    }
    if (rCmd && baseline.rules[rCmd] && typeof baseline.rules[rCmd] === 'object') {
      return baseline.rules[rCmd];
    }
  }
  if (Number.isInteger(baseline.passed) || Number.isInteger(baseline.executed)) {
    const bName = typeof baseline.name === 'string' ? baseline.name.trim() : '';
    const bCmd = typeof baseline.cmd === 'string' ? baseline.cmd.trim() : '';
    if ((!bName && !bCmd) || (rName && bName === rName) || (rCmd && bCmd === rCmd)) {
      return baseline;
    }
  }
  return null;
}

function evaluateTestRunnerTruth(rule, stdout, stderr, baseline) {
  const allowSkipped = Boolean(rule && rule.allow_skipped === true);
  const combined = `${typeof stdout === 'string' ? stdout : ''}\n${typeof stderr === 'string' ? stderr : ''}`;
  const parsed = parseTestRunnerOutput(combined);
  if (!parsed) {
    return { ok: true, parsed: null, errors: [] };
  }

  const errors = [];
  if (parsed.failed > 0) {
    errors.push(`failed ${parsed.failed} test(s) despite exit 0`);
  }
  if (!allowSkipped && parsed.skipped > 0) {
    errors.push(`skipped ${parsed.skipped} test(s) despite exit 0`);
  }
  if (!allowSkipped && parsed.todo > 0) {
    errors.push(`todo ${parsed.todo} test(s) despite exit 0`);
  }

  const match = findMatchingBaseline(baseline, rule);
  if (match) {
    if (Number.isInteger(match.passed) && parsed.passed < match.passed) {
      errors.push(`passed count regressed: ${parsed.passed} < baseline ${match.passed}`);
    }
    if (Number.isInteger(match.executed) && parsed.executed < match.executed) {
      errors.push(`executed test count regressed: ${parsed.executed} < baseline ${match.executed}`);
    }
  }

  return {
    ok: errors.length === 0,
    parsed,
    errors,
  };
}

function getBaselinePath(root) {
  return path.join(root, '.rattle', 'baseline.json');
}

function isSymlinkSafe(targetPath) {
  try {
    return fs.lstatSync(targetPath).isSymbolicLink();
  } catch {
    return false;
  }
}

function loadBaseline(root) {
  if (!root) return null;
  const rattleDir = path.join(root, '.rattle');
  const filePath = getBaselinePath(root);
  if (isSymlinkSafe(rattleDir) || isSymlinkSafe(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const clean = raw.startsWith('\uFEFF') ? raw.slice(1) : raw;
    const parsed = JSON.parse(clean);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveBaseline(root, data) {
  if (!root || !data || typeof data !== 'object') {
    throw new Error('invalid baseline root or payload');
  }
  const rattleDir = path.join(root, '.rattle');
  const filePath = getBaselinePath(root);

  if (isSymlinkSafe(rattleDir)) {
    throw new Error(`refusing to write baseline inside symlink directory: ${rattleDir}`);
  }
  fs.mkdirSync(rattleDir, { recursive: true });
  if (isSymlinkSafe(filePath)) {
    throw new Error(`refusing to overwrite symlink baseline file: ${filePath}`);
  }

  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  const fd = fs.openSync(tmpPath, 'wx', 0o600);
  try {
    fs.writeFileSync(fd, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  } finally {
    fs.closeSync(fd);
  }
  try {
    if (isSymlinkSafe(filePath)) {
      fs.unlinkSync(tmpPath);
      throw new Error(`refusing to overwrite symlink baseline file: ${filePath}`);
    }
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
  return filePath;
}

function clearBaseline(root) {
  if (!root) return false;
  const rattleDir = path.join(root, '.rattle');
  const filePath = getBaselinePath(root);
  if (isSymlinkSafe(rattleDir) || isSymlinkSafe(filePath)) {
    throw new Error(`refusing to remove symlink baseline file: ${filePath}`);
  }
  try {
    fs.unlinkSync(filePath);
    return true;
  } catch (err) {
    if (err && err.code === 'ENOENT') return false;
    throw err;
  }
}

function normalizeRelPath(p) {
  return String(p || '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '');
}

function matchesImmutablePattern(filePath, pattern) {
  const normFile = normalizeRelPath(filePath);
  const normPat = normalizeRelPath(pattern);
  if (!normPat) return false;

  if (/[*?]/.test(normPat)) {
    const escaped = normPat
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*\*/g, '<<GLOBSTAR>>')
      .replace(/\*/g, '[^/]*')
      .replace(/\?/g, '[^/]')
      .replace(/<<GLOBSTAR>>/g, '.*');
    return new RegExp(`^${escaped}$`, 'i').test(normFile);
  }

  if (normPat.endsWith('/')) {
    return normFile.startsWith(normPat);
  }
  return normFile === normPat || normFile.startsWith(`${normPat}/`);
}

function runGitSafe(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function parseNameStatusOutput(output) {
  const entries = [];
  for (const rawLine of String(output || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split('\t');
    if (parts.length < 2) continue;
    const status = parts[0].trim();
    const code = status[0].toUpperCase();
    // Only modified (M), deleted (D), renamed (R), or type-changed (T) violate immutability;
    // adding new test files (A) or copying (C) is allowed.
    if (code !== 'M' && code !== 'D' && code !== 'R' && code !== 'T') continue;
    if (code === 'R' && parts.length >= 3) {
      entries.push({ status, filePath: parts[1], targetPath: parts[2] });
    } else {
      entries.push({ status, filePath: parts[1], targetPath: null });
    }
  }
  return entries;
}

function checkImmutablePaths(root, config, opts = {}) {
  const immutableTests = Boolean(config && config.immutable_tests === true);
  const immutablePaths =
    config && Array.isArray(config.immutable_paths)
      ? config.immutable_paths.filter((p) => typeof p === 'string' && p.trim())
      : [];

  if (!immutableTests && immutablePaths.length === 0) {
    return { ok: true, violations: [] };
  }

  const cwd = root || process.cwd();
  try {
    runGitSafe(['rev-parse', '--is-inside-work-tree'], cwd);
  } catch {
    // Fail-open when not inside a git repository
    return { ok: true, violations: [] };
  }

  let repoPrefix = '';
  try {
    repoPrefix = normalizeRelPath(runGitSafe(['rev-parse', '--show-prefix'], cwd).trim());
    if (repoPrefix && !repoPrefix.endsWith('/')) {
      repoPrefix = `${repoPrefix}/`;
    }
  } catch {
    repoPrefix = '';
  }

  let rawDiff = '';
  try {
    if (opts.staged) {
      rawDiff = runGitSafe(['-c', 'core.quotepath=false', 'diff', '--cached', '--name-status'], cwd);
    } else if (typeof opts.diffRef === 'string' && opts.diffRef.trim()) {
      rawDiff = runGitSafe(['-c', 'core.quotepath=false', 'diff', opts.diffRef.trim(), '--name-status'], cwd);
    } else {
      let hasHead = false;
      try {
        runGitSafe(['rev-parse', '--verify', 'HEAD'], cwd);
        hasHead = true;
      } catch {
        hasHead = false;
      }
      if (hasHead) {
        rawDiff = runGitSafe(['-c', 'core.quotepath=false', 'diff', '--name-status', 'HEAD'], cwd);
      } else {
        rawDiff = `${runGitSafe(['-c', 'core.quotepath=false', 'diff', '--cached', '--name-status'], cwd)}\n${runGitSafe(
          ['-c', 'core.quotepath=false', 'diff', '--name-status'],
          cwd
        )}`;
      }
    }
  } catch {
    return { ok: true, violations: [] };
  }

  const entries = parseNameStatusOutput(rawDiff);
  const violations = [];
  const seen = new Set();

  for (const entry of entries) {
    const candidates = entry.targetPath ? [entry.filePath, entry.targetPath] : [entry.filePath];
    for (const candidate of candidates) {
      let normPath = normalizeRelPath(candidate);
      if (repoPrefix) {
        if (!normPath.startsWith(repoPrefix)) continue;
        normPath = normPath.slice(repoPrefix.length);
      }
      if (seen.has(`${entry.status}:${normPath}`)) continue;

      let matchedReason = '';
      if (immutableTests && isTestFile(normPath)) {
        matchedReason = `immutable test file (${entry.status}) ${normPath}`;
      } else {
        const hitPat = immutablePaths.find((pat) => matchesImmutablePattern(normPath, pat));
        if (hitPat) {
          matchedReason = `immutable path "${hitPat}" (${entry.status}) ${normPath}`;
        }
      }

      if (matchedReason) {
        seen.add(`${entry.status}:${normPath}`);
        violations.push({
          status: entry.status,
          filePath: normPath,
          reason: matchedReason,
        });
      }
    }
  }

  return {
    ok: violations.length === 0,
    violations,
  };
}

module.exports = {
  TEST_FILE_RE,
  isTestFile,
  isTestCommand,
  parseTestRunnerOutput,
  findMatchingBaseline,
  evaluateTestRunnerTruth,
  getBaselinePath,
  loadBaseline,
  saveBaseline,
  clearBaseline,
  checkImmutablePaths,
};
