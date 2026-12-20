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

const MODE_SUMMARIES = {
  lite: 'Lightweight mode: state requires/ensures for risky changes; warn only if .rattle/contract.json marks "done" with unmet checks.',
  full: 'Default mode: state requires/ensures/invariant before non-trivial edits; warn on test cheats/suppressions; re-run declared ensures on Stop.',
  strict: 'Maximum enforcement: hard-block newly added skips, deleted tests, weakened assertions, bare suppressions, and contract tampering in PreToolUse; enforce ensures on Stop.',
};

function getFallbackInstructions(mode) {
  const effective = normalizeMode(mode) || DEFAULT_MODE;
  const summary = MODE_SUMMARIES[effective] || MODE_SUMMARIES[DEFAULT_MODE];
  return [
    summary,
    '- Contract-First: before non-trivial edits, state requires, ensures (old -> new), invariant, and trust boundary.',
    '- Small trusted core: keep pure decision logic separate from I/O, auth, money, and external state.',
    '- Open-goal loop: verify with real execution. Never skip/delete tests, weaken assertions, write vacuous asserts, or add bare suppressions (# type: ignore, # noqa, @ts-ignore, eslint-disable).',
    '- Verdict: on non-trivial code changes or active contracts, end with `Verified:`, `Open goals:`, and `Axioms:`.',
    '- Commands: /open-rattle [lite|full|strict|off] · /open-rattle-spec · /open-rattle-verify · /open-rattle-audit · /open-rattle-help',
  ].join('\n');
}

function getRattleInstructions(mode, cwd = process.cwd()) {
  const effective = normalizeMode(mode) || DEFAULT_MODE;
  let output = `OPEN-RATTLE MODE ACTIVE — level: ${effective}\n\n${getFallbackInstructions(effective)}`;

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
