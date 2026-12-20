#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const HOMEPAGE = 'https://github.com/jjongguet/open-rattle';
const LICENSE = 'Apache-2.0';

const DESCRIPTIONS = {
  'open-rattle':
    'Contract-first engineering mode: state requires/ensures/invariants, keep a small trusted core, close open goals, report Verified/Open goals/Axioms.',
  'open-rattle-spec':
    'Draft requires, ensures, invariants, trust boundary, axioms, and open goals before editing non-trivial code.',
  'open-rattle-verify':
    'Inventory open goals, run real checks to close them, reject cheating passes, and end with a Verified / Open goals / Axioms verdict.',
  'open-rattle-audit':
    'Read-only audit for weakened ensures clauses, tightened requires, skipped tests, suppressions, misleading assertions, and hidden axioms.',
  'open-rattle-axioms':
    'Extract the trust boundary, I/O edges, and explicit external axioms that could invalidate a module contract or test verdict.',
  'open-rattle-help':
    'Quick reference for open-rattle modes, commands, .rattle/contract.json, rattle.toml, hooks, and environment variables.',
};

const NAMES = [
  'open-rattle',
  'open-rattle-spec',
  'open-rattle-verify',
  'open-rattle-audit',
  'open-rattle-axioms',
  'open-rattle-help',
];

function sourceBody(name) {
  const filePath = path.join(ROOT, 'skills', name, 'SKILL.md');
  const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  const normalized = raw.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n[\s\S]*?\n---\n*/);
  return match ? normalized.slice(match[0].length) : normalized;
}

function outPath(name) {
  return path.join(ROOT, '.openclaw', 'skills', name, 'SKILL.md');
}

function render(name) {
  const desc = DESCRIPTIONS[name];
  if (typeof desc !== 'string' || desc.length === 0) {
    throw new Error(`Missing description for skill: ${name}`);
  }
  if (desc.includes('\n') || desc.includes('\r') || desc.includes('"') || desc.length >= 160) {
    throw new Error(
      `Invalid description for ${name}: must be single-line, contain no double quotes, and be < 160 chars`,
    );
  }

  const body = sourceBody(name);
  const content = [
    '---',
    `name: ${name}`,
    `description: "${desc}"`,
    `homepage: ${HOMEPAGE}`,
    `license: ${LICENSE}`,
    '---',
    '',
    body.endsWith('\n') ? body : `${body}\n`,
  ].join('\n');

  return content;
}

function buildAll() {
  for (const name of NAMES) {
    const dest = outPath(name);
    const rendered = render(name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, rendered, 'utf8');
  }
  console.log(`Built ${NAMES.length} OpenClaw skills under .openclaw/skills/.`);
}

if (require.main === module) {
  buildAll();
}

module.exports = { DESCRIPTIONS, NAMES, render, outPath, sourceBody };
