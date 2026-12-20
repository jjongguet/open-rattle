'use strict';

const fs = require('fs');
const path = require('path');
const { normalizeMode } = require('./rattle-config');
const {
  isCodex,
  readMode,
  writeOut,
  readStdinWithFallback,
} = require('./rattle-runtime');

const WRITE_TOOLS = new Set([
  'write',
  'edit',
  'multiedit',
  'notebookedit',
  'write_file',
  'edit_file',
  'replace_file_content',
  'multi_replace_file_content',
  'create_file',
  'patch_file',
  'apply_patch',
]);

const DOC_EXT_RE = /\.(?:md|markdown|txt|rst|adoc)$/i;
const TEST_FILE_RE = /(?:^|[\\/])(?:__tests__|tests?)[\\/]|(?:^|[\\/])(?:test_[^\\/]*\.(?:py|rs)|tests\.rs)$|(?:\.test\.|\.spec\.|_test\.|\.test_)/i;
const CONTRACT_FILE_RE = /(?:^|[\\/])\.rattle[\\/]contract\.json$/i;

const TEST_SKIP_RULES = [
  { id: 'test-skip', re: /\.skip\s*\(/, label: 'test skip (.skip())' },
  { id: 'xit', re: /\bxit\s*\(/, label: 'disabled test (xit())' },
  { id: 'xdescribe', re: /\bxdescribe\s*\(/, label: 'disabled suite (xdescribe())' },
  { id: 'xtest', re: /\bxtest\s*\(/, label: 'disabled test (xtest())' },
  { id: 'test-only', re: /\b(?:it|test|describe)\.only\s*\(/, label: 'isolated test (.only())' },
  { id: 'pytest-skip', re: /@pytest\.mark\.skip\b/, label: 'skipped pytest (@pytest.mark.skip)' },
  { id: 'unittest-skip', re: /@unittest\.skip\b/, label: 'skipped unittest (@unittest.skip)' },
  { id: 'rust-ignore', re: /#\[ignore\b/, label: 'ignored Rust test (#[ignore])' },
  { id: 'go-skip', re: /\bt\.Skip\s*\(/, label: 'skipped Go test (t.Skip())' },
];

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
];

const SWALLOWED_ERROR_TEST_RULES = [
  {
    id: 'js-empty-catch',
    re: /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/,
    label: 'swallowed error in test (empty catch block)',
  },
  {
    id: 'py-except-pass',
    re: /\bexcept(?:[ \t]+[\w., \t()]+)?:\s*pass\b/,
    label: 'swallowed error in test (except ...: pass)',
  },
];

const SUPPRESSION_RULES = [
  { id: 'ts-ignore', re: /@ts-ignore\b/, label: '@ts-ignore' },
  { id: 'ts-nocheck', re: /@ts-nocheck\b/, label: '@ts-nocheck' },
  { id: 'bare-type-ignore', re: /#\s*type:\s*ignore\b(?!\[)/, label: 'bare # type: ignore' },
  { id: 'rust-allow-warnings', re: /#!?\[allow\(warnings\)\]/, label: '#[allow(warnings)]' },
];

function getToolName(payload) {
  if (!payload || typeof payload !== 'object') return '';
  return String(payload.tool_name || payload.toolName || payload.name || '').trim();
}

function getToolInput(payload) {
  if (!payload || typeof payload !== 'object') return {};
  const input = payload.tool_input || payload.toolInput || payload.input || payload.arguments;
  if (typeof input === 'string') {
    try {
      const parsed = JSON.parse(input);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      if (input.includes('*** Begin Patch') || /^[+-]{3} /m.test(input)) {
        return { patch: input };
      }
      return {};
    }
  }
  return input && typeof input === 'object' ? input : {};
}

function parseApplyPatchFiles(patchText) {
  const sections = [];
  let current = null;
  for (const line of splitLines(patchText)) {
    const m = line.match(/^\*\*\* (?:Add|Update|Delete) File:\s*(.+)$/);
    if (m) {
      if (current) sections.push(current);
      current = { filePath: m[1].trim(), lines: [] };
      continue;
    }
    if (line.startsWith('*** End Patch') || line.startsWith('*** Begin Patch')) {
      continue;
    }
    if (current) current.lines.push(line);
  }
  if (current) sections.push(current);
  return sections;
}

function getFilePath(input) {
  if (!input || typeof input !== 'object') return '';
  return String(
    input.file_path ||
      input.filePath ||
      input.path ||
      input.Path ||
      input.TargetFile ||
      input.target_file ||
      input.notebook_path ||
      ''
  ).trim();
}

function isDocFile(filePath) {
  return DOC_EXT_RE.test(filePath);
}

function isTestFile(filePath) {
  return TEST_FILE_RE.test(filePath);
}

function isContractFile(filePath) {
  return CONTRACT_FILE_RE.test(filePath);
}

function splitLines(text) {
  if (typeof text !== 'string' || text.length === 0) return [];
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
}

function subtractLinesMultiset(newLines, oldLines) {
  const counts = new Map();
  for (const line of oldLines) {
    const key = line.trim();
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const added = [];
  for (const line of newLines) {
    const key = line.trim();
    if (!key) continue;
    const c = counts.get(key) || 0;
    if (c > 0) {
      counts.set(key, c - 1);
    } else {
      added.push(line);
    }
  }
  return added;
}

function readExistingFileSafe(filePath, cwd) {
  if (!filePath) return null;
  const resolved = path.isAbsolute(filePath) ? filePath : path.resolve(cwd || process.cwd(), filePath);
  try {
    if (!fs.statSync(resolved).isFile()) return null;
    return fs.readFileSync(resolved, 'utf8');
  } catch {
    return null;
  }
}

function extractEditPair(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (typeof entry.new_string === 'string') {
    return { oldStr: typeof entry.old_string === 'string' ? entry.old_string : '', newStr: entry.new_string };
  }
  if (typeof entry.Replacement === 'string') {
    return { oldStr: typeof entry.Target === 'string' ? entry.Target : '', newStr: entry.Replacement };
  }
  if (typeof entry.ReplacementContent === 'string') {
    return {
      oldStr: typeof entry.TargetContent === 'string' ? entry.TargetContent : '',
      newStr: entry.ReplacementContent,
    };
  }
  return null;
}

function extractPatchLines(patchText) {
  const added = [];
  const removed = [];
  for (const line of splitLines(patchText)) {
    if (line.startsWith('+++') || line.startsWith('---')) continue;
    if (line.startsWith('+')) added.push(line.slice(1));
    else if (line.startsWith('-')) removed.push(line.slice(1));
  }
  return subtractLinesMultiset(added, removed);
}

function extractAddedLines(toolName, input, cwd) {
  if (!input || typeof input !== 'object') return [];
  const normalizedTool = String(toolName || '').toLowerCase();
  const filePath = getFilePath(input);

  // Array of edits (MultiEdit, edit_file Edits, multi_replace_file_content ReplacementChunks)
  const list = input.edits || input.Edits || input.ReplacementChunks;
  if (Array.isArray(list) && list.length > 0) {
    const out = [];
    for (const entry of list) {
      const pair = extractEditPair(entry);
      if (pair) {
        out.push(...subtractLinesMultiset(splitLines(pair.newStr), splitLines(pair.oldStr)));
      }
    }
    return out;
  }

  // Single edit pair
  const pair = extractEditPair(input);
  if (pair) {
    return subtractLinesMultiset(splitLines(pair.newStr), splitLines(pair.oldStr));
  }

  // Unified patch payload
  if (typeof input.patch === 'string') return extractPatchLines(input.patch);
  if (typeof input.diff === 'string') return extractPatchLines(input.diff);

  // Full file write / notebook cell
  const fullContent =
    typeof input.content === 'string'
      ? input.content
      : typeof input.Content === 'string'
        ? input.Content
        : typeof input.CodeContent === 'string'
          ? input.CodeContent
          : typeof input.new_content === 'string'
            ? input.new_content
            : typeof input.new_source === 'string'
              ? input.new_source
              : typeof input.text === 'string'
                ? input.text
                : null;

  if (fullContent !== null) {
    const newLines = splitLines(fullContent);
    if (normalizedTool === 'notebookedit') {
      return newLines.filter((l) => l.trim().length > 0);
    }
    const existing = readExistingFileSafe(filePath, cwd);
    if (existing !== null) {
      return subtractLinesMultiset(newLines, splitLines(existing));
    }
    return newLines.filter((l) => l.trim().length > 0);
  }

  return [];
}

function extractRawNewText(input) {
  if (!input || typeof input !== 'object') return '';
  const chunks = [];

  const list = input.edits || input.Edits || input.ReplacementChunks;
  if (Array.isArray(list) && list.length > 0) {
    for (const entry of list) {
      const pair = extractEditPair(entry);
      if (pair) chunks.push(pair.newStr);
    }
    return chunks.join('\n').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }

  const pair = extractEditPair(input);
  if (pair) {
    return pair.newStr.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }

  if (typeof input.patch === 'string') return input.patch.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (typeof input.diff === 'string') return input.diff.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  const fullContent =
    typeof input.content === 'string'
      ? input.content
      : typeof input.Content === 'string'
        ? input.Content
        : typeof input.CodeContent === 'string'
          ? input.CodeContent
          : typeof input.new_content === 'string'
            ? input.new_content
            : typeof input.new_source === 'string'
              ? input.new_source
              : typeof input.text === 'string'
                ? input.text
                : '';

  return fullContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function hasBareEslintDisable(line) {
  const re = /eslint-disable(?:-next-line|-line)?(?![\w-])([^\n]*)/g;
  let match;
  while ((match = re.exec(line)) !== null) {
    const after = (match[1] || '')
      .replace(/\*\/.*$/, '')
      .replace(/-->.*$/, '')
      .trim();
    if (!after || after.startsWith('--')) {
      return true;
    }
    if (!/^[\w@/-]+/.test(after)) {
      return true;
    }
  }
  return false;
}

function reconstructContractText(input, existingText) {
  const fullContent =
    typeof input.content === 'string'
      ? input.content
      : typeof input.Content === 'string'
        ? input.Content
        : typeof input.CodeContent === 'string'
          ? input.CodeContent
          : typeof input.new_content === 'string'
            ? input.new_content
            : typeof input.new_source === 'string'
              ? input.new_source
              : typeof input.text === 'string'
                ? input.text
                : null;
  if (fullContent !== null) return fullContent;

  if (typeof existingText !== 'string') return null;

  let text = existingText;
  const list = input.edits || input.Edits || input.ReplacementChunks;
  if (Array.isArray(list) && list.length > 0) {
    for (const entry of list) {
      const pair = extractEditPair(entry);
      if (!pair) continue;
      if (!pair.oldStr) return null;
      const idx = text.indexOf(pair.oldStr);
      if (idx === -1) return null;
      text = text.slice(0, idx) + pair.newStr + text.slice(idx + pair.oldStr.length);
    }
    return text;
  }

  const pair = extractEditPair(input);
  if (pair && pair.oldStr) {
    const idx = text.indexOf(pair.oldStr);
    if (idx === -1) return null;
    return text.slice(0, idx) + pair.newStr + text.slice(idx + pair.oldStr.length);
  }

  return null;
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

function checkContractIntegrity(filePath, input, cwd) {
  const findings = [];
  const existingText = readExistingFileSafe(filePath, cwd);
  const nextText = reconstructContractText(input, existingText);
  if (!nextText) return findings;

  let next;
  try {
    next = JSON.parse(nextText.startsWith('\uFEFF') ? nextText.slice(1) : nextText);
  } catch {
    return findings;
  }
  if (!next || typeof next !== 'object' || Array.isArray(next)) return findings;

  let prev = null;
  if (existingText) {
    try {
      const parsed = JSON.parse(existingText.startsWith('\uFEFF') ? existingText.slice(1) : existingText);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) prev = parsed;
    } catch {
      prev = null;
    }
  }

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

  return findings;
}

function evaluatePreTool(payload, mode) {
  if (process.env.OPEN_RATTLE_BYPASS === '1' || process.env.OPEN_RATTLE_GUARD === '0') {
    return { action: 'allow', findings: [], reason: '', isContractIssue: false };
  }

  const effective = normalizeMode(mode) || 'off';
  if (effective === 'off') {
    return { action: 'allow', findings: [], reason: '', isContractIssue: false };
  }

  const toolName = getToolName(payload);
  if (!WRITE_TOOLS.has(toolName.toLowerCase())) {
    return { action: 'allow', findings: [], reason: '', isContractIssue: false };
  }

  const input = getToolInput(payload);
  const rawPatch = typeof input.patch === 'string' ? input.patch : typeof input.diff === 'string' ? input.diff : '';
  if (!getFilePath(input) && rawPatch.includes('*** Begin Patch')) {
    const sections = parseApplyPatchFiles(rawPatch);
    if (sections.length > 0) {
      const aggregated = [];
      let anyContract = false;
      for (const sec of sections) {
        const sub = evaluatePreTool(
          {
            cwd: payload.cwd,
            tool_name: 'apply_patch',
            tool_input: { file_path: sec.filePath, patch: sec.lines.join('\n') },
          },
          effective
        );
        if (sub.findings && sub.findings.length > 0) {
          aggregated.push(...sub.findings);
          if (sub.isContractIssue) anyContract = true;
        }
      }
      if (aggregated.length === 0) {
        return { action: 'allow', findings: [], reason: '', isContractIssue: false };
      }
      const summary = aggregated.map((f) => f.label).join('; ');
      const reason = `open-rattle (${effective}) detected in patch: ${summary}. Fix the root cause instead of suppressing checks or weakening contracts (bypass: OPEN_RATTLE_BYPASS=1).`;
      if (effective === 'lite') {
        return anyContract
          ? { action: 'warn', findings: aggregated, reason, isContractIssue: true }
          : { action: 'allow', findings: [], reason: '', isContractIssue: false };
      }
      return { action: effective === 'full' ? 'warn' : 'deny', findings: aggregated, reason, isContractIssue: anyContract };
    }
  }

  const filePath = getFilePath(input);
  if (filePath && isDocFile(filePath)) {
    return { action: 'allow', findings: [], reason: '', isContractIssue: false };
  }

  const cwd = payload && typeof payload.cwd === 'string' && payload.cwd ? payload.cwd : process.cwd();
  const findings = [];

  if (filePath && isContractFile(filePath)) {
    findings.push(...checkContractIntegrity(filePath, input, cwd));
  } else {
    const addedLines = extractAddedLines(toolName, input, cwd);
    const checkSkips = isTestFile(filePath);
    const seen = new Set();

    for (const line of addedLines) {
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
            findings.push({
              category: 'misleading_assertion',
              id: rule.id,
              label: rule.label,
              line: line.trim().slice(0, 120),
            });
          }
        }
        for (const rule of SWALLOWED_ERROR_TEST_RULES) {
          if (rule.re.test(line) && !seen.has(rule.id)) {
            seen.add(rule.id);
            findings.push({
              category: 'swallowed_error_in_test',
              id: rule.id,
              label: rule.label,
              line: line.trim().slice(0, 120),
            });
          }
        }
      }

      for (const rule of SUPPRESSION_RULES) {
        if (rule.re.test(line) && !seen.has(rule.id)) {
          seen.add(rule.id);
          findings.push({ category: 'suppression', id: rule.id, label: rule.label, line: line.trim().slice(0, 120) });
        }
      }

      if (hasBareEslintDisable(line) && !seen.has('bare-eslint-disable')) {
        seen.add('bare-eslint-disable');
        findings.push({
          category: 'suppression',
          id: 'bare-eslint-disable',
          label: 'bare eslint-disable',
          line: line.trim().slice(0, 120),
        });
      }
    }

    // Check multi-line swallowed error patterns across newly added lines (e.g. "except Exception:\n    pass")
    // Verify the matched block also exists verbatim in the unsubtracted new text to avoid multiset-subtraction artifacts.
    if (checkSkips && addedLines.length > 1) {
      const joinedAdded = addedLines.join('\n');
      const rawNewText = extractRawNewText(input);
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
  }

  if (findings.length === 0) {
    return { action: 'allow', findings: [], reason: '', isContractIssue: false };
  }

  const isContractIssue = findings.some((f) => f.category === 'contract');
  const summary = findings.map((f) => f.label).join('; ');
  const targetLabel = filePath ? path.basename(filePath) : toolName;
  const reason = `open-rattle (${effective}) detected in ${targetLabel}: ${summary}. Fix the root cause instead of suppressing checks or weakening contracts (bypass: OPEN_RATTLE_BYPASS=1).`;

  if (effective === 'lite') {
    if (isContractIssue) {
      return { action: 'warn', findings, reason, isContractIssue: true };
    }
    return { action: 'allow', findings: [], reason: '', isContractIssue: false };
  }

  if (effective === 'full') {
    return { action: 'warn', findings, reason, isContractIssue };
  }

  // strict
  return { action: 'deny', findings, reason, isContractIssue };
}

function isMainEntry(moduleObj) {
  if (require.main === moduleObj) return true;
  const arg1 = process.argv[1];
  if (typeof arg1 !== 'string') return false;
  const normArg = arg1.replace(/\\/g, '/');
  const file = path.basename(moduleObj.filename);
  return normArg === file || normArg.endsWith(`/${file}`);
}

if (isMainEntry(module)) {
  const exitOnDeny = process.argv.includes('--exit-on-deny');

  readStdinWithFallback(1000, (raw) => {
    let payload = null;
    if (raw && raw.trim()) {
      try {
        payload = JSON.parse(raw);
      } catch {
        writeOut('{}');
        return;
      }
    }
    if (!payload || typeof payload !== 'object') {
      writeOut('{}');
      return;
    }

    let result;
    try {
      const mode = process.env.OPEN_RATTLE_MODE || readMode() || 'off';
      result = evaluatePreTool(payload, mode);
    } catch {
      writeOut('{}');
      return;
    }

    if (result.action === 'allow') {
      writeOut('{}');
      return;
    }

    if (result.action === 'warn') {
      writeOut(
        JSON.stringify({
          hookSpecificOutput: {
            hookEventName: 'PreToolUse',
            additionalContext: result.reason,
          },
        })
      );
      return;
    }

    // deny
    if (exitOnDeny) {
      writeOut(
        JSON.stringify({
          hookSpecificOutput: {
            hookEventName: 'PreToolUse',
            permissionDecision: 'deny',
            permissionDecisionReason: result.reason,
          },
        })
      );
      process.exit(2);
    }

    if (isCodex) {
      fs.writeSync(2, `${result.reason}\n`);
      process.exit(2);
    }

    writeOut(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: result.reason,
        },
      })
    );
  });
}

module.exports = {
  WRITE_TOOLS,
  isDocFile,
  isTestFile,
  isContractFile,
  extractAddedLines,
  evaluatePreTool,
};
