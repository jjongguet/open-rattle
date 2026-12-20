#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { SEMVER_RE, loadVersionFiles } = require('./check-versions');

const ROOT = path.resolve(__dirname, '..');

function stripBom(text) {
  return text.replace(/^\uFEFF/, '');
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function detectJsonIndent(text) {
  const match = text.match(/^\{\r?\n([ \t]+)"/m);
  return match ? match[1] : '  ';
}

function planUpdate(entry, nextVersion, rootDir = ROOT) {
  const fullPath = path.join(rootDir, entry.path);
  const raw = stripBom(fs.readFileSync(fullPath, 'utf8'));

  if (entry.format === 'json') {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed[entry.field] !== 'string') {
      throw new Error(`Missing string "${entry.field}" field in ${entry.path}`);
    }
    const oldVersion = parsed[entry.field];
    const indent = detectJsonIndent(raw);
    parsed[entry.field] = nextVersion;
    const updated = `${JSON.stringify(parsed, null, indent)}\n`;
    return { path: entry.path, fullPath, field: entry.field, oldVersion, updated };
  }

  if (entry.format === 'yaml') {
    const normalized = raw.replace(/\r\n/g, '\n');
    const re = new RegExp(
      `^(${escapeRegExp(entry.field)}:\\s*)(["']?)([^"'\\s]+)(["']?)`,
      'm',
    );
    const match = normalized.match(re);
    if (!match) {
      throw new Error(`Missing "${entry.field}:" field in ${entry.path}`);
    }
    const oldVersion = match[3];
    const replaced = normalized.replace(re, `$1$2${nextVersion}$4`);
    const updated = replaced.endsWith('\n') ? replaced : `${replaced}\n`;
    return { path: entry.path, fullPath, field: entry.field, oldVersion, updated };
  }

  throw new Error(`Unsupported format "${entry.format}" for ${entry.path}`);
}

function writeAtomic(fullPath, content) {
  const dir = path.dirname(fullPath);
  const tmpName = `.${path.basename(fullPath)}.${process.pid}.${Date.now()}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  fs.writeFileSync(tmpPath, content, 'utf8');
  try {
    fs.renameSync(tmpPath, fullPath);
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch (_) {
      // Ignore cleanup failure; surface the original rename error.
    }
    throw err;
  }
}

function parseArgs(argv) {
  let version = null;
  let dryRun = false;

  for (const arg of argv) {
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown flag: ${arg}`);
    } else if (version === null) {
      version = arg;
    } else {
      throw new Error(`Unexpected extra argument: ${arg}`);
    }
  }

  if (!version || !SEMVER_RE.test(version)) {
    throw new Error('Usage: node scripts/bump-version.js <X.Y.Z> [--dry-run]');
  }

  return { version, dryRun };
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  }

  let files;
  try {
    files = loadVersionFiles(ROOT);
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  }

  let plans;
  try {
    // Compute and validate every update before touching disk.
    plans = files.map((entry) => planUpdate(entry, args.version, ROOT));
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  }

  if (args.dryRun) {
    console.log(`[dry-run] Planned version bump to ${args.version} (${plans.length} files):`);
    for (const plan of plans) {
      const status =
        plan.oldVersion === args.version
          ? `unchanged (${plan.oldVersion})`
          : `${plan.oldVersion} -> ${args.version}`;
      console.log(`  ${plan.path} (${plan.field}): ${status}`);
    }
    console.log('No files modified.');
    console.log('Reminder: do NOT tag or publish until `npm run check && npm test` passes.');
    return;
  }

  for (const plan of plans) {
    writeAtomic(plan.fullPath, plan.updated);
    const status =
      plan.oldVersion === args.version
        ? `unchanged (${plan.oldVersion})`
        : `${plan.oldVersion} -> ${args.version}`;
    console.log(`  ${plan.path} (${plan.field}): ${status}`);
  }

  console.log(`Updated ${plans.length} version files to ${args.version}.`);
  console.log('Reminder: do NOT tag or publish until `npm run check && npm test` passes.');
}

if (require.main === module) {
  main();
}

module.exports = { parseArgs, planUpdate };
