#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = '.version-bump.json';
const SEMVER_RE = /^\d+\.\d+\.\d+$/;

function stripBom(text) {
  return text.replace(/^\uFEFF/, '');
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function loadVersionFiles(rootDir = ROOT) {
  const fullPath = path.join(rootDir, MANIFEST_PATH);
  const raw = stripBom(fs.readFileSync(fullPath, 'utf8'));
  const parsed = JSON.parse(raw);

  if (!parsed || !Array.isArray(parsed.files) || parsed.files.length === 0) {
    throw new Error(`${MANIFEST_PATH}: expected non-empty "files" array`);
  }

  return parsed.files.map((entry, idx) => {
    if (!entry || typeof entry.path !== 'string' || !entry.path.trim()) {
      throw new Error(`${MANIFEST_PATH}: files[${idx}].path must be a non-empty string`);
    }
    const field = typeof entry.field === 'string' && entry.field.trim() ? entry.field.trim() : 'version';
    const ext = path.extname(entry.path).toLowerCase();
    if (ext !== '.json' && ext !== '.yaml' && ext !== '.yml') {
      throw new Error(`${MANIFEST_PATH}: unsupported file extension "${ext}" for ${entry.path}`);
    }
    return { path: entry.path, field, format: ext === '.json' ? 'json' : 'yaml' };
  });
}

function parseVersion(entry, rootDir = ROOT) {
  const rel = entry.path;
  const field = entry.field || 'version';
  const ext = path.extname(rel).toLowerCase();
  const format = entry.format || (ext === '.json' ? 'json' : 'yaml');
  const fullPath = path.join(rootDir, rel);
  const content = stripBom(fs.readFileSync(fullPath, 'utf8'));

  if (format === 'json') {
    const parsed = JSON.parse(content);
    if (!parsed || typeof parsed[field] !== 'string') {
      throw new Error(`Missing string "${field}" field in ${rel}`);
    }
    return parsed[field];
  }

  if (format === 'yaml') {
    const normalized = content.replace(/\r\n/g, '\n');
    const re = new RegExp(`^${escapeRegExp(field)}:\\s*["']?([^"'\\s]+)["']?`, 'm');
    const match = normalized.match(re);
    if (!match) {
      throw new Error(`Missing "${field}:" field in ${rel}`);
    }
    return match[1];
  }

  throw new Error(`Unsupported version file format "${format}" for ${rel}`);
}

function checkVersions(env = process.env, rootDir = ROOT) {
  let files;
  try {
    files = loadVersionFiles(rootDir);
  } catch (err) {
    return { ok: false, errors: [err.message], shared: null, count: 0 };
  }

  const errors = [];
  const found = [];

  for (const entry of files) {
    let version;
    try {
      version = parseVersion(entry, rootDir);
    } catch (err) {
      errors.push(`${entry.path}: ${err.message}`);
      continue;
    }

    if (!SEMVER_RE.test(version)) {
      errors.push(`${entry.path}: invalid X.Y.Z semver "${version}"`);
      continue;
    }
    found.push({ path: entry.path, field: entry.field, version });
  }

  if (errors.length > 0) {
    return { ok: false, errors, shared: null, count: files.length };
  }

  const shared = found[0].version;
  for (const item of found) {
    if (item.version !== shared) {
      errors.push(`Version mismatch: ${item.path} (${item.field}) is ${item.version}, expected ${shared}`);
    }
  }

  if (env.GITHUB_REF_TYPE === 'tag' && typeof env.GITHUB_REF_NAME === 'string') {
    const tagVersion = env.GITHUB_REF_NAME.replace(/^v/, '');
    if (SEMVER_RE.test(tagVersion) && tagVersion !== shared) {
      errors.push(
        `Tag version mismatch: GITHUB_REF_NAME "${env.GITHUB_REF_NAME}" (${tagVersion}) !== ${shared}`,
      );
    }
  }

  return { ok: errors.length === 0, errors, shared, count: files.length };
}

function main() {
  const result = checkVersions();
  if (!result.ok) {
    for (const err of result.errors) {
      console.error(`ERROR: ${err}`);
    }
    process.exit(1);
  }
  console.log(`All ${result.count} version files pinned at ${result.shared}.`);
}

if (require.main === module) {
  main();
}

module.exports = {
  MANIFEST_PATH,
  SEMVER_RE,
  loadVersionFiles,
  parseVersion,
  checkVersions,
};
