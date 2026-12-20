'use strict';

const fs = require('fs');
const path = require('path');
const { DEFAULT_MODE, RUNTIME_MODES, normalizeMode } = require('./rattle-config');

const SKILL_PATH = path.resolve(__dirname, '..', 'skills', 'open-rattle', 'SKILL.md');

function stripFrontmatter(body) {
  const clean = body.startsWith('\uFEFF') ? body.slice(1) : body;
  const match = clean.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  return match ? clean.slice(match[0].length) : clean;
}

function filterSkillBodyForMode(body, mode) {
  const effective = normalizeMode(mode) || DEFAULT_MODE;
  const withoutFm = stripFrontmatter(typeof body === 'string' ? body : '');
  const lines = withoutFm.split(/\r?\n/);
  const out = [];

  for (const line of lines) {
    const tableMatch = line.match(/^\|\s*\*\*(.+?)\*\*\s*\|/);
    if (tableMatch) {
      const label = tableMatch[1].trim().toLowerCase();
      if (RUNTIME_MODES.includes(label)) {
        if (label === effective) out.push(line);
        continue;
      }
    }

    const bulletMatch = line.match(/^-\s*([^:]+):\s*"/);
    if (bulletMatch) {
      const label = bulletMatch[1].trim().toLowerCase();
      if (RUNTIME_MODES.includes(label)) {
        if (label === effective) out.push(line);
        continue;
      }
    }

    out.push(line);
  }

  return out.join('\n').trim();
}

function isFile(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function exists(targetPath) {
  try {
    fs.accessSync(targetPath, fs.constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function findActiveContractFiles(cwd = process.cwd()) {
  let dir = path.resolve(cwd || process.cwd());
  let contractPath = null;
  let tomlPath = null;
  let root = null;

  while (true) {
    const candidateContract = path.join(dir, '.rattle', 'contract.json');
    const candidateToml = path.join(dir, 'rattle.toml');
    if (!contractPath && isFile(candidateContract)) {
      contractPath = candidateContract;
      if (!root) root = dir;
    }
    if (!tomlPath && isFile(candidateToml)) {
      tomlPath = candidateToml;
      if (!root) root = dir;
    }

    if (exists(path.join(dir, '.git'))) {
      if (!root) root = dir;
      break;
    }

    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  return { contractPath, tomlPath, root };
}

function getFallbackInstructions(mode) {
  const effective = normalizeMode(mode) || DEFAULT_MODE;
  return [
    `Contract-first engineering mode (${effective}).`,
    '- Before non-trivial edits, state requires, ensures, invariant, and the trust boundary.',
    '- Keep the trusted computing base (TCB) small: separate pure logic from I/O, auth, money, and external state.',
    '- Close every open goal with real checks (tests, typecheck, assertions, or contract ensures).',
    '- Anti-cheating: never weaken ensures, loosen assertions, or add skips/ignores/@ts-ignore/bare suppressions.',
    '- End every reply with 3 lines: `Verified:`, `Open goals:`, and `Axioms:`.',
  ].join('\n');
}

function getRattleInstructions(mode, cwd = process.cwd()) {
  const effective = normalizeMode(mode) || DEFAULT_MODE;
  let body;
  try {
    const raw = fs.readFileSync(SKILL_PATH, 'utf8');
    body = filterSkillBodyForMode(raw, effective);
  } catch {
    body = getFallbackInstructions(effective);
  }

  let output = `OPEN-RATTLE MODE ACTIVE — level: ${effective}\n\n${body}`;

  const active = findActiveContractFiles(cwd);
  const found = [];
  if (active.contractPath) {
    found.push(active.root ? path.relative(active.root, active.contractPath) : active.contractPath);
  }
  if (active.tomlPath) {
    found.push(active.root ? path.relative(active.root, active.tomlPath) : active.tomlPath);
  }
  if (found.length > 0) {
    output += `\n\nActive contract files: ${found.join(', ')} (verified by Stop hook / open-rattle check).`;
  }

  return output;
}

module.exports = {
  filterSkillBodyForMode,
  findActiveContractFiles,
  getRattleInstructions,
  getFallbackInstructions,
};
