#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const EXCLUDED_DIRS = new Set(['node_modules', '.git', '.openclaw']);
const SCAN_SUBDIRS = ['docs', 'evals', 'examples', 'i18n', 'skills', path.join('.opencode', 'command'), '.github'];
const DOCS_SITE_SUBDIR = 'docs-site';

const EXTERNAL_SCHEME_RE = /^(?:https?:|mailto:|tel:|data:)/i;
const TEMPLATE_PLACEHOLDER_RE = /(?:<[^>]+>|\{\{[^}]+\}\}|\$\{[^}]+\}|^\{[^}]+\}$)/;

function isInsideRoot(resolvedPath, rootDir) {
  const rel = path.relative(rootDir, resolvedPath);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function readNormalized(fullPath) {
  return fs.readFileSync(fullPath, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

function walkFilesByExt(dir, exts, out) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (EXCLUDED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFilesByExt(full, exts, out);
    } else if (entry.isFile() && exts.some((ext) => entry.name.toLowerCase().endsWith(ext))) {
      out.push(full);
    }
  }
}

function collectMarkdownFiles(rootDir = ROOT) {
  const files = [];
  if (!fs.existsSync(rootDir)) return files;

  const rootEntries = fs.readdirSync(rootDir, { withFileTypes: true });
  rootEntries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of rootEntries) {
    if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      files.push(path.join(rootDir, entry.name));
    }
  }

  for (const sub of SCAN_SUBDIRS) {
    walkFilesByExt(path.join(rootDir, sub), ['.md'], files);
  }

  return Array.from(new Set(files)).sort();
}

function collectHtmlFiles(rootDir = ROOT) {
  const files = [];
  if (!fs.existsSync(rootDir)) return files;
  walkFilesByExt(path.join(rootDir, DOCS_SITE_SUBDIR), ['.html'], files);
  return Array.from(new Set(files)).sort();
}

function maskPreservingNewlines(text) {
  return text.replace(/[^\n]/g, ' ');
}

function stripHtmlIgnoredRegions(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, maskPreservingNewlines)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, maskPreservingNewlines)
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, maskPreservingNewlines);
}

function lineNumberAt(text, offset) {
  let line = 1;
  for (let i = 0; i < offset; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function extractHtmlIdsAndLinks(html) {
  const cleaned = stripHtmlIgnoredRegions(html);
  const slugs = new Set();
  const links = [];

  const idRe = /(?<![A-Za-z0-9_-])id\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let idMatch;
  while ((idMatch = idRe.exec(cleaned)) !== null) {
    const rawId = (idMatch[1] !== undefined ? idMatch[1] : idMatch[2]).trim().toLowerCase();
    if (rawId) slugs.add(rawId);
  }

  const htmlAttrRe = /(?<![A-Za-z0-9_-])(src|srcset|href)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let attrMatch;
  while ((attrMatch = htmlAttrRe.exec(cleaned)) !== null) {
    const attrName = attrMatch[1].toLowerCase();
    const rawValue = (attrMatch[2] !== undefined ? attrMatch[2] : attrMatch[3]).trim();
    if (!rawValue) continue;
    const lineNum = lineNumberAt(cleaned, attrMatch.index);
    if (attrName === 'srcset') {
      for (const candidate of rawValue.split(',')) {
        const urlToken = candidate.trim().split(/\s+/)[0];
        if (urlToken) {
          links.push({ line: lineNum, rawTarget: urlToken });
        }
      }
    } else {
      links.push({ line: lineNum, rawTarget: rawValue });
    }
  }

  return { slugs, links };
}

function stripInlineFormatting(text) {
  let out = String(text || '');
  // Remove inline HTML tags.
  out = out.replace(/<[^>]+>/g, '');
  // Unwrap inline images ![alt](url) -> alt and links [text](url) -> text.
  out = out.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  out = out.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  // Unwrap inline code spans while preserving their literal content.
  out = out.replace(/(`+)([\s\S]*?)\1/g, '$2');
  // Unwrap emphasis / strong / strikethrough markers.
  out = out.replace(/\*\*([\s\S]*?)\*\*/g, '$1');
  out = out.replace(/\*([\s\S]*?)\*/g, '$1');
  out = out.replace(/~~([\s\S]*?)~~/g, '$1');
  out = out.replace(/__([\s\S]*?)__/g, '$1');
  return out;
}

function slugifyHeading(rawHeading) {
  let text = stripInlineFormatting(rawHeading).trim().toLowerCase();
  // Remove trailing ATX closing hashes if present.
  text = text.replace(/\s+#+\s*$/, '').trim();
  // Keep Unicode letters/numbers (including Hangul), whitespace, underscores, and hyphens.
  text = text.replace(/[^\p{L}\p{N}\s_-]/gu, '');
  // Match GFM (github-slugger): trim outer whitespace, then replace each space with '-'
  // so headings like "Plugin & Hook Hosts" resolve to "plugin--hook-hosts".
  text = text.trim().replace(/\s/g, '-');
  return text;
}

function stripCodeSpansForLinkScan(line) {
  let out = '';
  let i = 0;
  while (i < line.length) {
    if (line[i] === '`') {
      let tickLen = 0;
      while (i + tickLen < line.length && line[i + tickLen] === '`') tickLen += 1;
      const close = '`'.repeat(tickLen);
      const end = line.indexOf(close, i + tickLen);
      if (end !== -1) {
        out += ' '.repeat(end + tickLen - i);
        i = end + tickLen;
        continue;
      }
      out += ' '.repeat(tickLen);
      i += tickLen;
      continue;
    }
    out += line[i];
    i += 1;
  }
  return out;
}

function extractHeadingsAndLinks(markdown) {
  const lines = markdown.split('\n');
  const slugs = new Set();
  const slugCounts = new Map();
  const links = [];

  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    const lineNum = idx + 1;

    const fenceMatch = line.match(/^[ ]{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
        continue;
      }
      if (marker[0] === fenceChar && marker.length >= fenceLen && /^[ ]*$/.test(line.slice(fenceMatch[0].length))) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
        continue;
      }
    }

    if (inFence) continue;

    // ATX headings (# through ######).
    const headingMatch = line.match(/^[ ]{0,3}(#{1,6})\s+(.+?)\s*$/);
    if (headingMatch) {
      const baseSlug = slugifyHeading(headingMatch[2]);
      if (baseSlug) {
        let candidate = baseSlug;
        const prev = slugCounts.get(baseSlug) || 0;
        if (prev > 0 || slugs.has(candidate)) {
          let n = prev > 0 ? prev : 1;
          while (slugs.has(`${baseSlug}-${n}`)) {
            n += 1;
          }
          candidate = `${baseSlug}-${n}`;
          slugCounts.set(baseSlug, n + 1);
        } else {
          slugCounts.set(baseSlug, 1);
        }
        slugs.add(candidate);
      }
    }

    // Extract inline markdown links [text](target) outside inline backticks.
    const cleanLine = stripCodeSpansForLinkScan(line);
    let pos = 0;
    while (pos < cleanLine.length) {
      const openBracket = cleanLine.indexOf('[', pos);
      if (openBracket === -1) break;
      if (openBracket > 0 && cleanLine[openBracket - 1] === '\\') {
        pos = openBracket + 1;
        continue;
      }
      const closeBracket = cleanLine.indexOf(']', openBracket + 1);
      if (closeBracket === -1) break;
      if (cleanLine[closeBracket + 1] !== '(') {
        pos = openBracket + 1;
        continue;
      }

      // Parse target respecting balanced parentheses.
      let cursor = closeBracket + 2;
      let depth = 1;
      while (cursor < cleanLine.length && depth > 0) {
        const ch = cleanLine[cursor];
        if (ch === '\\' && cursor + 1 < cleanLine.length) {
          cursor += 2;
          continue;
        }
        if (ch === '(') depth += 1;
        else if (ch === ')') depth -= 1;
        cursor += 1;
      }
      if (depth !== 0) {
        pos = closeBracket + 2;
        continue;
      }

      const rawInside = cleanLine.slice(closeBracket + 2, cursor - 1).trim();
      if (rawInside) {
        links.push({ line: lineNum, rawTarget: rawInside });
      }
      pos = cursor;
    }

    // Extract HTML src/srcset/href attributes outside fenced code blocks and inline backticks.
    const htmlAttrRe = /(?<![A-Za-z0-9_-])(src|srcset|href)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
    let attrMatch;
    while ((attrMatch = htmlAttrRe.exec(cleanLine)) !== null) {
      const attrName = attrMatch[1].toLowerCase();
      const rawValue = (attrMatch[2] !== undefined ? attrMatch[2] : attrMatch[3]).trim();
      if (!rawValue) continue;
      if (attrName === 'srcset') {
        for (const candidate of rawValue.split(',')) {
          const urlToken = candidate.trim().split(/\s+/)[0];
          if (urlToken) {
            links.push({ line: lineNum, rawTarget: urlToken });
          }
        }
      } else {
        links.push({ line: lineNum, rawTarget: rawValue });
      }
    }
  }

  return { slugs, links };
}

function parseLinkTarget(rawInside) {
  let target = rawInside.trim();
  if (target.startsWith('<')) {
    const endAngle = target.indexOf('>');
    if (endAngle !== -1) {
      target = target.slice(1, endAngle).trim();
    }
  } else {
    // Strip optional link title: path "title" or path 'title'.
    const spaceIdx = target.search(/\s+["']/);
    if (spaceIdx !== -1) {
      target = target.slice(0, spaceIdx).trim();
    }
  }
  return target;
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function checkDocLinks(rootDir = ROOT) {
  const mdFiles = collectMarkdownFiles(rootDir);
  const htmlFiles = collectHtmlFiles(rootDir);
  const files = Array.from(new Set([...mdFiles, ...htmlFiles])).sort();
  const docsSiteDir = path.join(rootDir, DOCS_SITE_SUBDIR);
  const parsedCache = new Map();
  const errors = [];
  let linkCount = 0;

  function getParsed(fullPath) {
    if (!parsedCache.has(fullPath)) {
      const content = readNormalized(fullPath);
      const parsed = fullPath.toLowerCase().endsWith('.html')
        ? extractHtmlIdsAndLinks(content)
        : extractHeadingsAndLinks(content);
      parsedCache.set(fullPath, parsed);
    }
    return parsedCache.get(fullPath);
  }

  for (const fullPath of files) {
    const relFile = path.relative(rootDir, fullPath).split(path.sep).join('/');
    const isHtmlFile = fullPath.toLowerCase().endsWith('.html');
    const inDocsSite = isInsideRoot(fullPath, docsSiteDir);
    const { slugs, links } = getParsed(fullPath);

    for (const { line, rawTarget } of links) {
      const target = parseLinkTarget(rawTarget);
      if (!target) continue;
      if (EXTERNAL_SCHEME_RE.test(target)) continue;
      if (TEMPLATE_PLACEHOLDER_RE.test(target)) continue;

      linkCount += 1;

      const hashIdx = target.indexOf('#');
      const rawPathPart = hashIdx === -1 ? target : target.slice(0, hashIdx);
      const rawAnchor = hashIdx === -1 ? '' : target.slice(hashIdx + 1);
      const pathNoQuery = rawPathPart.split('?')[0];
      const decodedPath = safeDecode(pathNoQuery);
      const decodedAnchor = safeDecode(rawAnchor).toLowerCase();

      if (!decodedPath) {
        // Same-file anchor.
        if (decodedAnchor && !slugs.has(decodedAnchor)) {
          const kind = isHtmlFile ? 'missing id anchor' : 'missing heading anchor';
          errors.push(`${relFile}:${line} -> #${rawAnchor} (${kind})`);
        }
        continue;
      }

      let resolved = decodedPath.startsWith('/')
        ? path.resolve(rootDir, `.${decodedPath}`)
        : path.resolve(path.dirname(fullPath), decodedPath);

      if (!isInsideRoot(resolved, rootDir)) {
        errors.push(`${relFile}:${line} -> ${target} (escapes repository root)`);
        continue;
      }

      if (!fs.existsSync(resolved)) {
        // pages.yml stages root assets/* into _site/assets/* alongside docs-site/*.
        const docsSiteAssetsDir = path.join(docsSiteDir, 'assets');
        if (inDocsSite && isInsideRoot(resolved, docsSiteAssetsDir)) {
          const stagedRel = path.relative(docsSiteDir, resolved);
          const rootAssetPath = path.resolve(rootDir, stagedRel);
          if (isInsideRoot(rootAssetPath, rootDir) && fs.existsSync(rootAssetPath)) {
            resolved = rootAssetPath;
          }
        }
      }

      if (!fs.existsSync(resolved)) {
        errors.push(`${relFile}:${line} -> ${target} (target does not exist)`);
        continue;
      }

      const lowerResolved = resolved.toLowerCase();
      if (decodedAnchor && (lowerResolved.endsWith('.md') || lowerResolved.endsWith('.html'))) {
        let targetStat;
        try {
          targetStat = fs.statSync(resolved);
        } catch {
          errors.push(`${relFile}:${line} -> ${target} (target unreadable)`);
          continue;
        }
        if (targetStat.isFile()) {
          const targetParsed = getParsed(resolved);
          if (!targetParsed.slugs.has(decodedAnchor)) {
            const kind = lowerResolved.endsWith('.html') ? 'missing id anchor' : 'missing heading anchor';
            errors.push(`${relFile}:${line} -> ${target} (${kind} #${rawAnchor})`);
          }
        }
      }
    }
  }

  return { fileCount: files.length, linkCount, errors };
}

function main() {
  const { fileCount, linkCount, errors } = checkDocLinks();
  if (errors.length > 0) {
    for (const err of errors) {
      console.error(`ERROR: ${err}`);
    }
    process.exit(1);
  }
  console.log(`Checked ${fileCount} markdown/html files and ${linkCount} links/anchors; all valid.`);
}

if (require.main === module) {
  main();
}

module.exports = { checkDocLinks, slugifyHeading };
