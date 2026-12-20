'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Normalize line endings to LF.
 * @param {string} text
 * @returns {string}
 */
function normalizeNewlines(text) {
  return String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/**
 * Unquote a simple YAML scalar wrapped in matching single or double quotes.
 * @param {string} value
 * @returns {string}
 */
function unquoteScalar(value) {
  const trimmed = value.trim();
  if (trimmed.length >= 2) {
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
      return trimmed
        .slice(1, -1)
        .replace(/\\"/g, '"')
        .replace(/\\n/g, '\n')
        .replace(/\\\\/g, '\\');
    }
    if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
      return trimmed.slice(1, -1).replace(/''/g, "'");
    }
  }
  return trimmed;
}

/**
 * Join lines of a YAML block scalar (`>` or `|`, with optional chomping `-`/`+`).
 * @param {string[]} lines
 * @param {string} indicator
 * @returns {string}
 */
function formatBlockScalar(lines, indicator) {
  const chomp = indicator.slice(1);
  let minIndent = Infinity;
  for (const line of lines) {
    if (line.trim().length === 0) continue;
    const match = line.match(/^(\s*)/);
    if (match && match[1].length < minIndent) {
      minIndent = match[1].length;
    }
  }
  if (!Number.isFinite(minIndent)) {
    return '';
  }

  const stripped = lines.map((line) =>
    line.length >= minIndent ? line.slice(minIndent) : ''
  );

  let joined;
  if (indicator.startsWith('>')) {
    const paragraphs = [];
    let current = [];
    for (const line of stripped) {
      if (line.trim() === '') {
        if (current.length > 0) {
          paragraphs.push(current.join(' '));
          current = [];
        }
        paragraphs.push('');
      } else {
        current.push(line.trim());
      }
    }
    if (current.length > 0) {
      paragraphs.push(current.join(' '));
    }
    joined = paragraphs.join('\n');
  } else {
    joined = stripped.join('\n');
  }

  if (chomp === '-') {
    return joined.replace(/\n+$/, '');
  }
  if (chomp === '+') {
    return joined;
  }
  return joined.replace(/\n+$/, '') + (joined.length > 0 ? '\n' : '');
}

/**
 * Parse YAML frontmatter and markdown body.
 * Supports CRLF, simple key/value scalars, quoted scalars, and block scalars (`>`, `|`, `>-`, `|-`, `>+`, `|+`).
 * @param {string} raw
 * @returns {{ frontmatter: Record<string, string>, body: string }}
 */
function parseFrontmatter(raw) {
  const normalized = normalizeNewlines(raw);
  if (!normalized.startsWith('---\n')) {
    return { frontmatter: {}, body: normalized.trim() };
  }

  const endIdx = normalized.indexOf('\n---', 3);
  if (endIdx === -1) {
    return { frontmatter: {}, body: normalized.trim() };
  }

  const afterFence = normalized.indexOf('\n', endIdx + 4);
  const fmText = normalized.slice(4, endIdx);
  const body = afterFence === -1 ? '' : normalized.slice(afterFence + 1).trim();

  const lines = fmText.split('\n');
  /** @type {Record<string, string>} */
  const frontmatter = {};

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      i += 1;
      continue;
    }

    const match = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!match) {
      i += 1;
      continue;
    }

    const key = match[1];
    const rest = match[2].trim();

    if (/^[>|][+-]?$/.test(rest)) {
      const blockLines = [];
      i += 1;
      while (i < lines.length) {
        const nextLine = lines[i];
        if (nextLine.trim() === '' || /^\s+/.test(nextLine)) {
          blockLines.push(nextLine);
          i += 1;
        } else {
          break;
        }
      }
      frontmatter[key] = formatBlockScalar(blockLines, rest).trim();
      continue;
    }

    frontmatter[key] = unquoteScalar(rest);
    i += 1;
  }

  return { frontmatter, body };
}

/**
 * Parse a markdown command file for OpenCode registration.
 * @param {string} filePath
 * @returns {{ name: string, description: string, template: string, argumentHint: string, frontmatter: Record<string, string> }}
 */
function parseCommandFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const { frontmatter, body } = parseFrontmatter(raw);
  const fallbackName = path.basename(filePath, path.extname(filePath));
  return {
    name: frontmatter.name || fallbackName,
    description: frontmatter.description || '',
    template: body,
    argumentHint: frontmatter['argument-hint'] || '',
    frontmatter,
  };
}

/**
 * Parse a SKILL.md file for OpenCode registration.
 * @param {string} filePath
 * @returns {{ name: string, description: string, body: string, content: string, argumentHint: string, frontmatter: Record<string, string> }}
 */
function parseSkillFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const { frontmatter, body } = parseFrontmatter(raw);
  const fallbackName = path.basename(path.dirname(filePath));
  return {
    name: frontmatter.name || fallbackName,
    description: frontmatter.description || '',
    body,
    content: body,
    argumentHint: frontmatter['argument-hint'] || '',
    frontmatter,
  };
}

module.exports = {
  parseFrontmatter,
  parseCommandFile,
  parseSkillFile,
};
