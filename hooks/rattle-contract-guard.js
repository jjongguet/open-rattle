'use strict';

const fs = require('fs');
const path = require('path');
const { normalizeMode } = require('./rattle-config');
const {
  isCodex,
  isCursor,
  isCopilot,
  isAntigravity,
  isGemini,
  isAntigravityPayload,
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
  'write_to_file',
  'edit_file',
  'replace_file_content',
  'multi_replace_file_content',
  'create_file',
  'create',
  'patch_file',
  'apply_patch',
  'patch',
  'strreplace',
  'search_replace',
  'replace',
]);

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

function getToolName(payload) {
  if (!payload || typeof payload !== 'object') return '';
  if (payload.toolCall && typeof payload.toolCall === 'object' && payload.toolCall.name) {
    return String(payload.toolCall.name).trim();
  }
  return String(payload.tool_name || payload.toolName || payload.name || '').trim();
}

function getToolInput(payload) {
  if (!payload || typeof payload !== 'object') return {};
  const input =
    (payload.toolCall && typeof payload.toolCall === 'object' ? payload.toolCall.args : undefined) ||
    payload.tool_input ||
    payload.toolInput ||
    payload.toolArgs ||
    payload.input ||
    payload.arguments;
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

function isPythonFile(filePath) {
  return PY_EXT_RE.test(filePath);
}

function isRustFile(filePath) {
  return RS_EXT_RE.test(filePath);
}

function stripCodeStringsKeepComments(line, isPy) {
  const s = String(line || '');
  let out = '';
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (isPy && ch === '#') {
      return out + s.slice(i);
    }
    if (!isPy && ch === '/' && s[i + 1] === '/') {
      return out + s.slice(i);
    }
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
    if (c > 0) {
      removedCounts.set(key, c - 1);
    } else {
      added.push(line);
    }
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
    if (c > 0) {
      addedCounts.set(key, c - 1);
    } else {
      removed.push(line);
    }
  }

  return { added, removed };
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

function looksLikePatchText(str) {
  return (
    typeof str === 'string' &&
    (str.includes('*** Begin Patch') ||
      /^diff --git /m.test(str) ||
      (/^\+\+\+ /m.test(str) && /^--- /m.test(str)) ||
      /^@@ /m.test(str))
  );
}

function extractPatchText(input, toolName = '') {
  if (!input || typeof input !== 'object') return null;
  if (typeof input.patch === 'string') return input.patch;
  if (typeof input.patchText === 'string') return input.patchText;
  if (typeof input.diff === 'string') return input.diff;
  const normalizedTool = String(toolName || '').toLowerCase();
  const isPatchTool = normalizedTool === 'apply_patch' || normalizedTool === 'patch' || normalizedTool === 'patch_file';
  if (typeof input.command === 'string' && (isPatchTool || looksLikePatchText(input.command))) {
    return input.command;
  }
  if (typeof input.input === 'string' && (isPatchTool || looksLikePatchText(input.input))) {
    return input.input;
  }
  return null;
}

function extractEditPair(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (typeof entry.new_string === 'string') {
    return { oldStr: typeof entry.old_string === 'string' ? entry.old_string : '', newStr: entry.new_string };
  }
  if (typeof entry.newString === 'string') {
    return { oldStr: typeof entry.oldString === 'string' ? entry.oldString : '', newStr: entry.newString };
  }
  if (typeof entry.new_str === 'string') {
    return { oldStr: typeof entry.old_str === 'string' ? entry.old_str : '', newStr: entry.new_str };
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

function extractPatchDiffLines(patchText) {
  const added = [];
  const removed = [];
  for (const line of splitLines(patchText)) {
    if (line.startsWith('+++') || line.startsWith('---')) continue;
    if (line.startsWith('+')) added.push(line.slice(1));
    else if (line.startsWith('-')) removed.push(line.slice(1));
  }
  return diffLinesMultiset(added, removed);
}

function extractPatchLines(patchText) {
  return extractPatchDiffLines(patchText).added;
}

function extractDiffLines(toolName, input, cwd) {
  if (!input || typeof input !== 'object') return { added: [], removed: [], rawNewText: '' };
  const normalizedTool = String(toolName || '').toLowerCase();
  const filePath = getFilePath(input);

  // Array of edits (MultiEdit, edit_file Edits, multi_replace_file_content ReplacementChunks)
  const list = input.edits || input.Edits || input.ReplacementChunks;
  if (Array.isArray(list) && list.length > 0) {
    const added = [];
    const removed = [];
    const chunks = [];
    for (const entry of list) {
      const pair = extractEditPair(entry);
      if (pair) {
        const diff = diffLinesMultiset(splitLines(pair.newStr), splitLines(pair.oldStr));
        added.push(...diff.added);
        removed.push(...diff.removed);
        chunks.push(pair.newStr);
      }
    }
    return {
      added,
      removed,
      rawNewText: chunks.join('\n').replace(/\r\n/g, '\n').replace(/\r/g, '\n'),
    };
  }

  // Single edit pair
  const pair = extractEditPair(input);
  if (pair) {
    const diff = diffLinesMultiset(splitLines(pair.newStr), splitLines(pair.oldStr));
    return {
      added: diff.added,
      removed: diff.removed,
      rawNewText: pair.newStr.replace(/\r\n/g, '\n').replace(/\r/g, '\n'),
    };
  }

  // Unified patch payload (including OpenCode V2 patchText, Codex apply_patch command, OmO apply_patch input)
  const patchText = extractPatchText(input, normalizedTool);
  if (patchText !== null) {
    const diff = extractPatchDiffLines(patchText);
    return { ...diff, rawNewText: patchText.replace(/\r\n/g, '\n').replace(/\r/g, '\n') };
  }

  // Full file write / notebook cell / Copilot create file_text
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
              : typeof input.file_text === 'string'
                ? input.file_text
                : typeof input.text === 'string'
                  ? input.text
                  : null;

  if (fullContent !== null) {
    const newLines = splitLines(fullContent);
    const rawNewText = fullContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if (normalizedTool === 'notebookedit') {
      return { added: newLines.filter((l) => l.trim().length > 0), removed: [], rawNewText };
    }
    const existing = readExistingFileSafe(filePath, cwd);
    if (existing !== null) {
      const diff = diffLinesMultiset(newLines, splitLines(existing));
      return { ...diff, rawNewText };
    }
    return { added: newLines.filter((l) => l.trim().length > 0), removed: [], rawNewText };
  }

  return { added: [], removed: [], rawNewText: '' };
}

function extractAddedLines(toolName, input, cwd) {
  return extractDiffLines(toolName, input, cwd).added;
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

  const patchText = extractPatchText(input);
  if (patchText !== null) return patchText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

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
              : typeof input.file_text === 'string'
                ? input.file_text
                : typeof input.text === 'string'
                  ? input.text
                  : '';

  return fullContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function hasBareEslintDisable(line) {
  const re = /(?:\/\/|\/\*|<!--)\s*eslint-disable(?:-next-line|-line)?(?![\w-])([^\n]*)/g;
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

function applySimplePatchToText(existingText, patchText) {
  if (typeof existingText !== 'string' || typeof patchText !== 'string') return null;
  const srcLines = splitLines(existingText);
  const patchLines = splitLines(patchText);
  const hunks = [];
  let current = null;

  for (const line of patchLines) {
    if (line.startsWith('@@')) {
      current = { oldLines: [], newLines: [] };
      hunks.push(current);
      continue;
    }
    if (line.startsWith('---') || line.startsWith('+++') || line.startsWith('diff --git ') || line.startsWith('index ') || line.startsWith('*** ')) {
      continue;
    }
    if (!current) {
      if (line.startsWith('+') || line.startsWith('-') || line.startsWith(' ')) {
        current = { oldLines: [], newLines: [] };
        hunks.push(current);
      } else {
        continue;
      }
    }
    if (line.startsWith('+')) {
      current.newLines.push(line.slice(1));
    } else if (line.startsWith('-')) {
      current.oldLines.push(line.slice(1));
    } else if (line.startsWith(' ')) {
      const ctx = line.slice(1);
      current.oldLines.push(ctx);
      current.newLines.push(ctx);
    }
  }

  if (hunks.length === 0) return null;
  let result = srcLines.slice();
  for (const hunk of hunks) {
    if (hunk.oldLines.length === 0) {
      result.push(...hunk.newLines);
      continue;
    }
    let foundIdx = -1;
    for (let i = 0; i <= result.length - hunk.oldLines.length; i += 1) {
      let ok = true;
      for (let j = 0; j < hunk.oldLines.length; j += 1) {
        if (result[i + j] !== hunk.oldLines[j]) {
          ok = false;
          break;
        }
      }
      if (ok) {
        foundIdx = i;
        break;
      }
    }
    if (foundIdx === -1) return null;
    result.splice(foundIdx, hunk.oldLines.length, ...hunk.newLines);
  }
  return result.join('\n');
}

function reconstructContractText(input, existingText, toolName = '') {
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
              : typeof input.file_text === 'string'
                ? input.file_text
                : typeof input.text === 'string'
                  ? input.text
                  : null;
  if (fullContent !== null) return fullContent;

  const patchText = extractPatchText(input, toolName);
  if (patchText !== null) {
    const applied = applySimplePatchToText(existingText, patchText);
    if (applied !== null) return applied;
    // Fallback for newly added contract patch where all content lines are '+'
    const addedOnly = [];
    let hasRemoved = false;
    for (const line of splitLines(patchText)) {
      if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@') || line.startsWith('*** ')) continue;
      if (line.startsWith('+')) addedOnly.push(line.slice(1));
      else if (line.startsWith('-')) hasRemoved = true;
    }
    if (!hasRemoved && addedOnly.length > 0) return addedOnly.join('\n');
    return null;
  }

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

function checkContractIntegrity(filePath, input, cwd, toolName = '') {
  const existingText = readExistingFileSafe(filePath, cwd);
  const nextText = reconstructContractText(input, existingText, toolName);
  if (!nextText) return [];

  let next;
  try {
    next = JSON.parse(nextText.startsWith('\uFEFF') ? nextText.slice(1) : nextText);
  } catch {
    return [];
  }
  if (!next || typeof next !== 'object' || Array.isArray(next)) return [];

  let prev = null;
  if (existingText) {
    try {
      const parsed = JSON.parse(existingText.startsWith('\uFEFF') ? existingText.slice(1) : existingText);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) prev = parsed;
    } catch {
      prev = null;
    }
  }

  return checkContractObject(next, prev);
}

function isRuleInScope(rule, filePath) {
  if (!rule.scope || rule.scope === 'all' || !filePath) return true;
  if (rule.scope === 'py') return isPythonFile(filePath);
  if (rule.scope === 'rs') return isRustFile(filePath);
  return true;
}

function countMatchingLines(lines, regexes) {
  let count = 0;
  for (const line of lines) {
    if (regexes.some((re) => re.test(line))) count += 1;
  }
  return count;
}

function scanRemovedTestLines(filePath, addedLines, removedLines) {
  if (!filePath || !isTestFile(filePath) || isDocFile(filePath)) return [];
  if (!Array.isArray(removedLines) || removedLines.length === 0) return [];

  const findings = [];
  const removedTestCount = countMatchingLines(removedLines, TEST_CASE_RES);
  const addedTestCount = countMatchingLines(addedLines, [...TEST_CASE_RES, ...SKIPPED_TEST_CASE_RES]);
  const removedAssertCount = countMatchingLines(removedLines, TEST_ASSERTION_RES);
  const addedAssertCount = countMatchingLines(addedLines, TEST_ASSERTION_RES);
  const removedStrictCount = countMatchingLines(removedLines, [STRICT_ASSERTION_RE]);
  const addedStrictCount = countMatchingLines(addedLines, [STRICT_ASSERTION_RE]);
  const removedWeakCount = countMatchingLines(removedLines, [WEAK_ASSERTION_RE]);
  const addedWeakCount = countMatchingLines(addedLines, [WEAK_ASSERTION_RE]);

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

  return findings;
}

function scanAddedLinesForFile(filePath, addedLines, rawNewText = '') {
  if (filePath && isDocFile(filePath)) return [];
  const findings = [];
  const checkSkips = isTestFile(filePath);
  const isPy = isPythonFile(filePath);
  const seen = new Set();

  for (const line of addedLines) {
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
      if (!isRuleInScope(rule, filePath)) continue;
      if (rule.re.test(cleanLine) && !seen.has(rule.id)) {
        seen.add(rule.id);
        findings.push({ category: 'suppression', id: rule.id, label: rule.label, line: line.trim().slice(0, 120) });
      }
    }

    if (hasBareEslintDisable(cleanLine) && !seen.has('bare-eslint-disable')) {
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

  return findings;
}

function unescapeGitQuotedPath(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i += 1) {
    if (str[i] === '\\' && i + 1 < str.length) {
      const oct = str.slice(i + 1, i + 4);
      if (/^[0-7]{3}$/.test(oct)) {
        bytes.push(parseInt(oct, 8));
        i += 3;
        continue;
      }
      const next = str[i + 1];
      if (next === 'n') bytes.push(10);
      else if (next === 't') bytes.push(9);
      else if (next === 'r') bytes.push(13);
      else bytes.push(...Buffer.from(next, 'utf8'));
      i += 1;
    } else {
      bytes.push(...Buffer.from(str[i], 'utf8'));
    }
  }
  return Buffer.from(bytes).toString('utf8');
}

function stripDiffPrefix(rawPath, prefix) {
  let p = String(rawPath || '').trim();
  if (p.startsWith('"') && p.endsWith('"') && p.length >= 2) {
    p = unescapeGitQuotedPath(p.slice(1, -1));
  }
  if (p.startsWith(prefix)) return p.slice(prefix.length);
  return p;
}

function parseUnifiedDiffFiles(diffText) {
  const sections = [];
  let current = null;

  const flush = () => {
    if (current && current.filePath && !current.skip) {
      sections.push(current);
    }
    current = null;
  };

  for (const line of splitLines(diffText)) {
    const gitMatch = line.match(/^diff --git\s+a\/(.+?)\s+b\/(.+)$/);
    if (gitMatch) {
      flush();
      current = { filePath: gitMatch[2].trim(), added: [], removed: [], rawLines: [], skip: false };
      continue;
    }

    if (line.startsWith('+++ ')) {
      const target = line.slice(4).trim();
      if (target === '/dev/null') {
        if (current) current.skip = true;
        else current = { filePath: '', added: [], removed: [], rawLines: [], skip: true };
      } else {
        const nextPath = stripDiffPrefix(target, 'b/');
        if (!current) {
          current = { filePath: nextPath, added: [], removed: [], rawLines: [], skip: false };
        } else {
          current.filePath = nextPath;
          current.skip = false;
        }
      }
      continue;
    }

    if (
      line.startsWith('--- ') ||
      line.startsWith('index ') ||
      line.startsWith('new file mode ') ||
      line.startsWith('deleted file mode ') ||
      line.startsWith('old mode ') ||
      line.startsWith('new mode ') ||
      line.startsWith('similarity index ') ||
      line.startsWith('rename from ') ||
      line.startsWith('rename to ') ||
      line.startsWith('Binary files ')
    ) {
      continue;
    }

    if (!current || current.skip) continue;
    current.rawLines.push(line);
    if (line.startsWith('@@')) continue;
    if (line.startsWith('+')) {
      current.added.push(line.slice(1));
    } else if (line.startsWith('-')) {
      current.removed.push(line.slice(1));
    }
  }

  flush();
  return sections;
}

function resolveAction(findings, effective, targetLabel, isPatch) {
  if (!findings || findings.length === 0 || effective === 'off') {
    return { action: 'allow', findings: [], reason: '', isContractIssue: false };
  }

  const isContractIssue = findings.some((f) => f.category === 'contract');
  const summary = findings.map((f) => f.label).join('; ');
  const where = isPatch ? 'in patch' : `in ${targetLabel}`;
  const reason = `open-rattle (${effective}) detected ${where}: ${summary}. Fix the root cause instead of suppressing checks or weakening contracts (bypass: OPEN_RATTLE_BYPASS=1).`;

  if (effective === 'lite') {
    if (isContractIssue) {
      return { action: 'warn', findings, reason, isContractIssue: true };
    }
    return { action: 'allow', findings: [], reason: '', isContractIssue: false };
  }

  if (effective === 'full') {
    return { action: 'warn', findings, reason, isContractIssue };
  }

  return { action: 'deny', findings, reason, isContractIssue };
}

function evaluateDiffText(diffText, mode = 'strict', opts = {}) {
  const effective = normalizeMode(mode) || 'off';
  if (effective === 'off' || typeof diffText !== 'string' || !diffText.trim()) {
    return { action: 'allow', findings: [], filesChecked: 0, reason: '' };
  }

  const cwd = opts && typeof opts.cwd === 'string' && opts.cwd ? opts.cwd : null;
  const sections = parseUnifiedDiffFiles(diffText);
  const aggregated = [];
  let filesChecked = 0;

  for (const sec of sections) {
    if (!sec.filePath || isDocFile(sec.filePath)) continue;
    filesChecked += 1;

    if (isContractFile(sec.filePath)) {
      let contractObj = null;
      let prevObj = null;
      if (cwd) {
        const diskText = readExistingFileSafe(sec.filePath, cwd);
        if (diskText) {
          try {
            const parsedPrev = JSON.parse(diskText.startsWith('\uFEFF') ? diskText.slice(1) : diskText);
            if (parsedPrev && typeof parsedPrev === 'object' && !Array.isArray(parsedPrev)) {
              prevObj = parsedPrev;
            }
          } catch {
            prevObj = null;
          }
          if (sec.rawLines && sec.rawLines.length > 0) {
            const patched = applySimplePatchToText(diskText, sec.rawLines.join('\n'));
            if (patched) {
              try {
                const parsedNext = JSON.parse(patched.startsWith('\uFEFF') ? patched.slice(1) : patched);
                if (parsedNext && typeof parsedNext === 'object' && !Array.isArray(parsedNext)) {
                  contractObj = parsedNext;
                }
              } catch {
                contractObj = null;
              }
            }
          }
        }
      }
      if (!contractObj && sec.removed.length === 0 && sec.added.length > 0) {
        try {
          const raw = sec.added.join('\n');
          const parsed = JSON.parse(raw.startsWith('\uFEFF') ? raw.slice(1) : raw);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            contractObj = parsed;
          }
        } catch {
          contractObj = null;
        }
      }
      if (contractObj) {
        for (const f of checkContractObject(contractObj, prevObj)) {
          aggregated.push({ filePath: sec.filePath, ...f });
        }
      } else {
        // Partial hunk without on-disk base: flag explicit status change to done/closed with added false checks
        const addedJoined = sec.added.join('\n');
        const statusMatch = addedJoined.match(/"status"\s*:\s*"(done|closed)"/i);
        if (statusMatch) {
          const hasFalseCheck = /:\s*false\b/.test(addedJoined);
          if (hasFalseCheck) {
            aggregated.push({
              filePath: sec.filePath,
              category: 'contract',
              id: 'contract-done-with-false-checks',
              label: `contract patch sets status "${statusMatch[1].toLowerCase()}" with false check`,
            });
          }
        }
      }
      continue;
    }

    const diff = diffLinesMultiset(sec.added, sec.removed);
    const rawNewText = sec.added.join('\n');
    const fileFindings = [
      ...scanAddedLinesForFile(sec.filePath, diff.added, rawNewText),
      ...scanRemovedTestLines(sec.filePath, diff.added, diff.removed),
    ];
    for (const f of fileFindings) {
      aggregated.push({ filePath: sec.filePath, ...f });
    }
  }

  const resolved = resolveAction(aggregated, effective, 'diff', true);
  return {
    action: resolved.action,
    findings: resolved.findings,
    filesChecked,
    reason: resolved.reason,
  };
}

function auditFileContent(filePath, content, mode = 'strict') {
  const effective = normalizeMode(mode) || 'off';
  if (effective === 'off' || !filePath || isDocFile(filePath) || typeof content !== 'string') {
    return { action: 'allow', findings: [], reason: '' };
  }

  let rawFindings = [];
  if (isContractFile(filePath)) {
    try {
      const parsed = JSON.parse(content.startsWith('\uFEFF') ? content.slice(1) : content);
      rawFindings = checkContractObject(parsed, null);
    } catch {
      rawFindings = [];
    }
  } else {
    const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const lines = splitLines(normalized).filter((l) => l.trim().length > 0);
    rawFindings = scanAddedLinesForFile(filePath, lines, normalized);
  }

  const tagged = rawFindings.map((f) => ({ filePath, ...f }));
  const resolved = resolveAction(tagged, effective, path.basename(filePath), false);
  return {
    action: resolved.action,
    findings: resolved.findings,
    reason: resolved.reason,
  };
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
  const rawPatch = extractPatchText(input, toolName) || '';
  if (!getFilePath(input) && rawPatch.includes('*** Begin Patch')) {
    const sections = parseApplyPatchFiles(rawPatch);
    if (sections.length > 0) {
      const aggregated = [];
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
        }
      }
      return resolveAction(aggregated, effective, toolName, true);
    }
  }

  if (!getFilePath(input) && (rawPatch.includes('diff --git ') || /^\+\+\+ /m.test(rawPatch))) {
    const sections = parseUnifiedDiffFiles(rawPatch);
    if (sections.length > 0) {
      const aggregated = [];
      for (const sec of sections) {
        if (!sec.filePath || isDocFile(sec.filePath)) continue;
        if (isContractFile(sec.filePath)) {
          if (sec.removed.length === 0 && sec.added.length > 0) {
            try {
              const raw = sec.added.join('\n');
              const parsed = JSON.parse(raw.startsWith('\uFEFF') ? raw.slice(1) : raw);
              aggregated.push(...checkContractObject(parsed, null));
            } catch {
              // skip partial contract JSON safely
            }
          }
          continue;
        }
        const diff = diffLinesMultiset(sec.added, sec.removed);
        aggregated.push(
          ...scanAddedLinesForFile(sec.filePath, diff.added, sec.added.join('\n')),
          ...scanRemovedTestLines(sec.filePath, diff.added, diff.removed)
        );
      }
      return resolveAction(aggregated, effective, toolName, true);
    }
  }

  const filePath = getFilePath(input);
  if (filePath && isDocFile(filePath)) {
    return { action: 'allow', findings: [], reason: '', isContractIssue: false };
  }

  const cwd = payload && typeof payload.cwd === 'string' && payload.cwd ? payload.cwd : process.cwd();
  const findings = [];

  if (filePath && isContractFile(filePath)) {
    findings.push(...checkContractIntegrity(filePath, input, cwd, toolName));
  } else {
    const diff = extractDiffLines(toolName, input, cwd);
    findings.push(
      ...scanAddedLinesForFile(filePath, diff.added, diff.rawNewText),
      ...scanRemovedTestLines(filePath, diff.added, diff.removed)
    );
  }

  const targetLabel = filePath ? path.basename(filePath) : toolName;
  return resolveAction(findings, effective, targetLabel, false);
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
      if (isAntigravity || isAntigravityPayload(payload) || isGemini) {
        writeOut(JSON.stringify({ decision: 'allow' }));
      } else if (isCursor) {
        writeOut(JSON.stringify({ permission: 'allow' }));
      } else {
        writeOut('{}');
      }
      return;
    }

    if (result.action === 'warn') {
      if (isCursor) {
        writeOut(JSON.stringify({ permission: 'allow', agent_message: result.reason }));
      } else if (isCopilot) {
        writeOut(JSON.stringify({ permissionDecision: 'allow', additionalContext: result.reason }));
      } else if (isGemini) {
        writeOut(JSON.stringify({ decision: 'allow', systemMessage: result.reason }));
      } else if (isAntigravity || isAntigravityPayload(payload)) {
        writeOut(JSON.stringify({ decision: 'allow' }));
      } else {
        writeOut(
          JSON.stringify({
            hookSpecificOutput: {
              hookEventName: 'PreToolUse',
              additionalContext: result.reason,
            },
          })
        );
      }
      return;
    }

    // deny
    if (isCursor) {
      writeOut(
        JSON.stringify({
          permission: 'deny',
          user_message: result.reason,
          agent_message: result.reason,
        })
      );
      return;
    }

    if (isCopilot) {
      writeOut(
        JSON.stringify({
          permissionDecision: 'deny',
          permissionDecisionReason: result.reason,
        })
      );
      return;
    }

    if (isAntigravity || isAntigravityPayload(payload) || isGemini) {
      writeOut(JSON.stringify({ decision: 'deny', reason: result.reason }));
      return;
    }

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
  extractDiffLines,
  evaluatePreTool,
  evaluateDiffText,
  auditFileContent,
};
