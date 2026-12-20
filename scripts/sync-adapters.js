#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const openclaw = require('./build-openclaw-skills');

const ROOT = path.resolve(__dirname, '..');

const DEFAULT_FRONTMATTER = {
  'adapters/rules/cursor/open-rattle.mdc': [
    '---',
    'description: open-rattle contract-first engineering mode. Lock requires/ensures/invariants before coding and never fake a pass.',
    'globs:',
    'alwaysApply: true',
    '---',
  ].join('\n'),
  'adapters/rules/kiro/open-rattle.md': [
    '---',
    'title: open-rattle contract-first engineering mode',
    'inclusion: always',
    '---',
  ].join('\n'),
};

const RULE_TARGETS = [
  { rel: 'adapters/rules/cursor/open-rattle.mdc', frontmatter: true },
  { rel: 'adapters/rules/windsurf/open-rattle.md', frontmatter: false },
  { rel: 'adapters/rules/cline/open-rattle.md', frontmatter: false },
  { rel: 'adapters/rules/antigravity/open-rattle.md', frontmatter: false },
  { rel: 'adapters/rules/qoder/open-rattle.md', frontmatter: false },
  { rel: 'adapters/rules/kiro/open-rattle.md', frontmatter: true },
  { rel: '.github/copilot-instructions.md', frontmatter: false },
  { rel: 'rules/AGENTS.md', frontmatter: false },
];

function readNormalized(filePath) {
  return fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

function writeNormalized(filePath, content) {
  const lf = content.replace(/\r\n/g, '\n');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, lf, 'utf8');
}

function canonicalAgentsBody(agentsText) {
  return agentsText
    .replace(/\n+$/, '')
    .replace(/\n\n\(Yes, this file also applies[\s\S]*?\)$/, '')
    .trim();
}

function extractFrontmatter(relPath) {
  const fullPath = path.join(ROOT, relPath);
  if (fs.existsSync(fullPath)) {
    const text = readNormalized(fullPath);
    const match = text.match(/^(---\n[\s\S]*?\n---)(?:\n|$)/);
    if (match) {
      return match[1];
    }
  }
  const fallback = DEFAULT_FRONTMATTER[relPath];
  if (!fallback) {
    throw new Error(`Missing default frontmatter for ${relPath}`);
  }
  return fallback;
}

function syncRules() {
  const agentsPath = path.join(ROOT, 'AGENTS.md');
  const agentsText = readNormalized(agentsPath);
  const body = canonicalAgentsBody(agentsText);

  const written = [];
  for (const target of RULE_TARGETS) {
    const fullPath = path.join(ROOT, target.rel);
    const content = target.frontmatter
      ? `${extractFrontmatter(target.rel)}\n\n${body}\n`
      : `${body}\n`;
    writeNormalized(fullPath, content);
    written.push(target.rel);
  }
  return written;
}

function syncHermesManifest() {
  const src = path.join(ROOT, 'plugin.yaml');
  const destRel = '.hermes-plugin/plugin.yaml';
  const dest = path.join(ROOT, destRel);
  const content = readNormalized(src);
  writeNormalized(dest, content);
  return destRel;
}

function syncOpenClawSkills() {
  const written = [];
  for (const name of openclaw.NAMES) {
    const dest = openclaw.outPath(name);
    const rendered = openclaw.render(name);
    writeNormalized(dest, rendered);
    written.push(path.relative(ROOT, dest).split(path.sep).join('/'));
  }
  return written;
}

function syncAll() {
  const rules = syncRules();
  const hermes = syncHermesManifest();
  const openclawSkills = syncOpenClawSkills();
  return { rules, hermes, openclawSkills };
}

function main() {
  const result = syncAll();
  console.log(
    [
      `Synced ${result.rules.length} rule copies from AGENTS.md.`,
      `Synced ${result.hermes} from plugin.yaml.`,
      `Synced ${result.openclawSkills.length} OpenClaw skills under .openclaw/skills/.`,
    ].join('\n'),
  );
}

if (require.main === module) {
  main();
}

module.exports = {
  DEFAULT_FRONTMATTER,
  RULE_TARGETS,
  canonicalAgentsBody,
  syncRules,
  syncHermesManifest,
  syncOpenClawSkills,
  syncAll,
};
