#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

const RULE_COPIES = [
  { rel: 'adapters/rules/cursor/open-rattle.mdc', frontmatter: true },
  { rel: 'adapters/rules/windsurf/open-rattle.md', frontmatter: false },
  { rel: 'adapters/rules/cline/open-rattle.md', frontmatter: false },
  { rel: 'adapters/rules/antigravity/open-rattle.md', frontmatter: false },
  { rel: 'adapters/rules/qoder/open-rattle.md', frontmatter: false },
  { rel: 'adapters/rules/kiro/open-rattle.md', frontmatter: true },
  { rel: '.github/copilot-instructions.md', frontmatter: false },
  { rel: 'rules/AGENTS.md', frontmatter: false },
];

const INVARIANTS = [
  'requires',
  'ensures',
  'invariant',
  'old -> new',
  'open goals',
  'Never weaken an ensures clause or loosen a test assertion to make a failure pass',
  'Never silently tighten a requires clause to dodge an edge case',
  'Never add skip, only, ignore, @ts-ignore, or cheating mocks to fake a pass',
  'No misleading contracts',
  'Small trusted core',
  'Verified:',
  'Open goals:',
  'Axioms:',
];

function readNormalized(relPath) {
  const fullPath = path.join(ROOT, relPath);
  const raw = fs.readFileSync(fullPath, 'utf8').replace(/^\uFEFF/, '');
  return raw.replace(/\r\n/g, '\n');
}

function stripFrontmatter(text) {
  return text.replace(/^---\n[\s\S]*?\n---\n*/, '');
}

function canonicalAgentsBody(agentsText) {
  return agentsText
    .replace(/\n+$/, '')
    .replace(/\n\n\(Yes, this file also applies[\s\S]*?\)$/, '')
    .trim();
}

function checkRuleCopies() {
  const errors = [];

  let agentsText;
  let skillText;
  try {
    agentsText = readNormalized('AGENTS.md');
  } catch (err) {
    return [`Missing or unreadable AGENTS.md: ${err.message}`];
  }
  try {
    skillText = readNormalized('skills/open-rattle/SKILL.md');
  } catch (err) {
    return [`Missing or unreadable skills/open-rattle/SKILL.md: ${err.message}`];
  }

  const expectedBody = canonicalAgentsBody(agentsText);

  for (const copy of RULE_COPIES) {
    let text;
    try {
      text = readNormalized(copy.rel);
    } catch (err) {
      errors.push(`Missing rule copy: ${copy.rel} (${err.message})`);
      continue;
    }

    const body = (copy.frontmatter ? stripFrontmatter(text) : text).trim();
    if (body !== expectedBody) {
      errors.push(`Rule copy out of sync with AGENTS.md: ${copy.rel}`);
    }
  }

  for (const phrase of INVARIANTS) {
    if (!agentsText.includes(phrase)) {
      errors.push(`Missing invariant in AGENTS.md: ${JSON.stringify(phrase)}`);
    }
    if (!skillText.includes(phrase)) {
      errors.push(`Missing invariant in skills/open-rattle/SKILL.md: ${JSON.stringify(phrase)}`);
    }
  }

  return errors;
}

function main() {
  const errors = checkRuleCopies();
  if (errors.length > 0) {
    for (const err of errors) {
      console.error(`ERROR: ${err}`);
    }
    process.exit(1);
  }
  console.log(
    `Rule copies match AGENTS.md; ${INVARIANTS.length} rule invariants present in SKILL.md and AGENTS.md.`,
  );
}

if (require.main === module) {
  main();
}

module.exports = { INVARIANTS, RULE_COPIES, checkRuleCopies };
