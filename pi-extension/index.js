import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const SKILLS_DIR = path.join(REPO_ROOT, 'skills');

const {
  DEFAULT_MODE,
  RUNTIME_MODES,
  getDefaultMode,
  getQuietStartup,
  getHideStatus,
  normalizeMode,
  writeDefaultMode: coreWriteDefaultMode,
  isDeactivationCommand,
} = require(path.join(REPO_ROOT, 'hooks/rattle-config.js'));

const {
  getRattleInstructions,
  filterSkillBodyForMode: coreFilterSkillBodyForMode,
} = require(path.join(REPO_ROOT, 'hooks/rattle-instructions.js'));

const {
  evaluatePreTool,
} = require(path.join(REPO_ROOT, 'hooks/rattle-contract-guard.js'));

const {
  runContractCheck,
} = require(path.join(REPO_ROOT, 'hooks/rattle-ensures.js'));

const SECTION_START = '<!-- open-rattle:start -->';
const SECTION_END = '<!-- open-rattle:end -->';
const SECTION_RE = /\n*<!-- open-rattle:start -->[\s\S]*?<!-- open-rattle:end -->\n*/g;
const ENTRY_TYPE = 'open-rattle-mode';
const STATUS_KEY = 'open-rattle';

const ALIAS_SKILLS = [
  { name: 'open-rattle-spec', description: 'Draft requires/ensures/invariants/axioms/open goals before editing.' },
  { name: 'open-rattle-verify', description: 'Inventory and close open goals with real checks and emit Verdict.' },
  { name: 'open-rattle-audit', description: 'Adversarial audit for weakened contracts, cheating tests, and hidden axioms.' },
  { name: 'open-rattle-axioms', description: 'Extract the trust boundary and explicit verdict.axioms list.' },
  { name: 'open-rattle-help', description: 'Quick reference for open-rattle modes, commands, contracts, and hooks.' },
];

function getValidModes() {
  return Array.isArray(RUNTIME_MODES) && RUNTIME_MODES.length > 0
    ? RUNTIME_MODES
    : ['lite', 'full', 'strict', 'off'];
}

export function filterSkillBodyForMode(body, mode) {
  return coreFilterSkillBodyForMode(body, mode);
}

export function readDefaultMode() {
  const mode = normalizeMode(getDefaultMode());
  return mode || DEFAULT_MODE || 'full';
}

export function readQuietStartup() {
  return Boolean(getQuietStartup());
}

export function writeDefaultMode(mode) {
  const normalized = normalizeMode(mode);
  if (!normalized || !getValidModes().includes(normalized)) {
    throw new Error(`Invalid open-rattle default mode: ${mode}`);
  }
  return coreWriteDefaultMode(normalized);
}

export function completeOpenRattleArgs(input) {
  const raw = String(input || '');
  const trimmed = raw.trim();
  const hasTrailingSpace = /\s$/.test(raw);
  const parts = trimmed.length > 0 ? trimmed.split(/\s+/) : [];
  const runtimeModes = getValidModes();
  const topLevel = [...runtimeModes, 'status', 'default'];

  if (parts.length === 0) {
    return topLevel;
  }

  if (parts.length === 1 && !hasTrailingSpace) {
    const prefix = parts[0].toLowerCase();
    return topLevel.filter((item) => item.startsWith(prefix));
  }

  if (parts[0].toLowerCase() === 'default') {
    const subPrefix = hasTrailingSpace ? '' : (parts[1] || '').toLowerCase();
    if (parts.length > 2 || (parts.length === 2 && hasTrailingSpace)) {
      return [];
    }
    return runtimeModes.filter((item) => item.startsWith(subPrefix));
  }

  return [];
}

export function resolveSessionMode(entries, fallbackMode) {
  if (Array.isArray(entries)) {
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i];
      if (entry && entry.type === 'custom' && entry.customType === ENTRY_TYPE) {
        const stored = normalizeMode(entry.data?.mode ?? entry.data);
        if (stored && getValidModes().includes(stored)) {
          return stored;
        }
      }
    }
  }
  const fallback = normalizeMode(fallbackMode);
  if (fallback && getValidModes().includes(fallback)) {
    return fallback;
  }
  return readDefaultMode();
}

export function parseOpenRattleCommand(rawArgs) {
  const text = String(rawArgs || '').trim();
  if (!text) {
    return { action: 'toggle' };
  }

  const parts = text.split(/\s+/);
  const head = parts[0].toLowerCase();

  if (head === 'status') {
    return { action: 'status' };
  }

  if (head === 'default') {
    const target = normalizeMode(parts[1]);
    if (!target || !getValidModes().includes(target)) {
      return {
        action: 'error',
        message: 'Usage: /open-rattle default <lite|full|strict|off>',
      };
    }
    return { action: 'default', mode: target };
  }

  const mode = normalizeMode(head);
  if (mode && getValidModes().includes(mode) && parts.length === 1) {
    return { action: 'set', mode };
  }

  return {
    action: 'error',
    message: 'Usage: /open-rattle [lite|full|strict|off|status|default <mode>]',
  };
}

function stripInjectedSection(systemPrompt) {
  if (typeof systemPrompt !== 'string') return '';
  return systemPrompt.replace(SECTION_RE, '\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

function injectModeSection(systemPrompt, mode, cwd) {
  const base = stripInjectedSection(systemPrompt);
  if (mode === 'off') {
    return base;
  }
  const instructions = String(getRattleInstructions(mode, cwd || process.cwd()) || '').trim();
  if (!instructions) {
    return base;
  }
  const block = `${SECTION_START}\n${instructions}\n${SECTION_END}`;
  return base ? `${base}\n\n${block}` : block;
}

function readSkillBody(skillName) {
  const skillPath = path.join(SKILLS_DIR, skillName, 'SKILL.md');
  if (!fs.existsSync(skillPath)) return null;
  const raw = fs.readFileSync(skillPath, 'utf8').replace(/\r\n/g, '\n');
  if (raw.startsWith('---\n')) {
    const endIdx = raw.indexOf('\n---', 3);
    if (endIdx !== -1) {
      const after = raw.indexOf('\n', endIdx + 4);
      return after === -1 ? '' : raw.slice(after + 1).trim();
    }
  }
  return raw.trim();
}

function updateStatus(ctx, mode, active = false) {
  if (!ctx?.ui?.setStatus) return;
  if (getHideStatus() || mode === 'off') {
    ctx.ui.setStatus(STATUS_KEY, undefined);
    return;
  }
  const dot = active ? '●' : '○';
  ctx.ui.setStatus(STATUS_KEY, `${dot} rattle:${mode}`);
}

function notify(ctx, message, level = 'info') {
  if (typeof ctx?.ui?.notify === 'function') {
    ctx.ui.notify(message, level);
  }
}

function persistSessionMode(pi, mode) {
  if (typeof pi?.appendEntry === 'function') {
    pi.appendEntry(ENTRY_TYPE, { mode });
  }
}

function getBranchEntries(ctx) {
  if (typeof ctx?.sessionManager?.getBranch === 'function') {
    return ctx.sessionManager.getBranch();
  }
  if (typeof ctx?.sessionManager?.getEntries === 'function') {
    return ctx.sessionManager.getEntries();
  }
  return [];
}

export default function openRattleExtension(pi) {
  let currentMode = readDefaultMode();
  let agentRunning = false;

  const syncFromSession = (ctx, announce = false) => {
    currentMode = resolveSessionMode(getBranchEntries(ctx), readDefaultMode());
    updateStatus(ctx, currentMode, agentRunning);
    if (announce && !readQuietStartup() && currentMode !== 'off') {
      notify(ctx, `open-rattle active (mode: ${currentMode})`, 'info');
    }
  };

  pi.registerCommand('open-rattle', {
    description: 'Switch or check open-rattle contract-first mode (lite|full|strict|off|status|default <mode>).',
    getArgumentCompletions: (prefix) =>
      completeOpenRattleArgs(prefix).map((value) => ({ value, label: value })),
    handler: async (args, ctx) => {
      const parsed = parseOpenRattleCommand(args);

      if (parsed.action === 'error') {
        notify(ctx, parsed.message, 'warning');
        return;
      }

      if (parsed.action === 'status') {
        notify(ctx, `open-rattle mode: ${currentMode} (default: ${readDefaultMode()})`, 'info');
        updateStatus(ctx, currentMode, agentRunning);
        return;
      }

      if (parsed.action === 'default') {
        writeDefaultMode(parsed.mode);
        notify(ctx, `open-rattle default mode set to: ${parsed.mode}`, 'info');
        return;
      }

      if (parsed.action === 'toggle') {
        if (currentMode === 'off') {
          currentMode = readDefaultMode();
          if (currentMode === 'off') currentMode = 'full';
          persistSessionMode(pi, currentMode);
          updateStatus(ctx, currentMode, agentRunning);
          notify(ctx, `open-rattle enabled (mode: ${currentMode})`, 'info');
        } else {
          notify(ctx, `open-rattle mode: ${currentMode} (default: ${readDefaultMode()})`, 'info');
        }
        return;
      }

      if (parsed.action === 'set') {
        currentMode = parsed.mode;
        persistSessionMode(pi, currentMode);
        updateStatus(ctx, currentMode, agentRunning);
        notify(ctx, `open-rattle mode set to: ${currentMode}`, 'info');
      }
    },
  });

  for (const skill of ALIAS_SKILLS) {
    pi.registerCommand(skill.name, {
      description: skill.description,
      expandPromptTemplates: true,
      handler: async (args, ctx) => {
        const body = readSkillBody(skill.name);
        if (!body) {
          notify(ctx, `Skill file not found: skills/${skill.name}/SKILL.md`, 'error');
          return;
        }
        const trimmedArgs = String(args || '').trim();
        const prompt = trimmedArgs ? `${body}\n\nTarget: ${trimmedArgs}` : body;
        if (typeof pi.sendUserMessage === 'function') {
          pi.sendUserMessage(prompt);
        } else {
          notify(ctx, `Loaded ${skill.name} (no sendUserMessage hook available).`, 'info');
        }
      },
    });
  }

  pi.registerCommand('open-rattle-check', {
    description: 'Run open-rattle contract checks (rattle.toml and .rattle/contract.json) without modifying files.',
    handler: async (_args, ctx) => {
      const res = runContractCheck(ctx?.cwd || process.cwd());
      if (!res || !res.hasContract) {
        notify(ctx, 'open-rattle check: no rattle.toml or .rattle/contract.json found.', 'info');
        return;
      }
      if (res.ok) {
        notify(ctx, `open-rattle check PASS (${res.passed} passed, ${res.elapsed_ms}ms)`, 'info');
        return;
      }
      const parts = [];
      if (Array.isArray(res.results)) {
        const failed = res.results.filter((r) => r && !r.ok);
        if (failed.length > 0) {
          parts.push(`failed ensures: ${failed.map((r) => `${r.name || r.cmd}${r.error ? ` (${r.error})` : ''}`).join(', ')}`);
        }
      }
      if (Array.isArray(res.unmet_checks) && res.unmet_checks.length > 0) {
        parts.push(`unmet checks: ${res.unmet_checks.join(', ')}`);
      }
      if (Array.isArray(res.open_goals) && res.open_goals.length > 0) {
        const goals = res.open_goals.map((g) => (typeof g === 'string' ? g : g?.id || g?.name || JSON.stringify(g)));
        parts.push(`open goals: ${goals.join(', ')}`);
      }
      const summary = parts.length > 0 ? parts.join('; ') : `${res.failed || 0} failed`;
      notify(ctx, `open-rattle check FAIL (${summary}, ${res.elapsed_ms}ms)`, 'warning');
    },
  });

  pi.on('input', async (event, ctx) => {
    const text = typeof event?.text === 'string' ? event.text : '';
    if (text && isDeactivationCommand(text) && currentMode !== 'off') {
      currentMode = 'off';
      persistSessionMode(pi, 'off');
      updateStatus(ctx, 'off', agentRunning);
      notify(ctx, 'open-rattle disabled for this session.', 'info');
    }
  });

  pi.on('session_start', async (_event, ctx) => {
    syncFromSession(ctx, true);
  });

  pi.on('session_tree', async (_event, ctx) => {
    syncFromSession(ctx, false);
  });

  pi.on('session_switch', async (_event, ctx) => {
    syncFromSession(ctx, false);
  });

  pi.on('session_branch', async (_event, ctx) => {
    syncFromSession(ctx, false);
  });

  pi.on('session_compact', async (_event, ctx) => {
    syncFromSession(ctx, false);
  });

  pi.on('tool_call', async (event, ctx) => {
    if (currentMode === 'off') return;
    const res = evaluatePreTool(
      {
        tool_name: event?.toolName || event?.name,
        tool_input: event?.input || event?.args,
        cwd: ctx?.cwd || process.cwd(),
      },
      currentMode
    );
    if (res?.action === 'deny') {
      return { block: true, reason: res.reason };
    }
    if (res?.action === 'warn') {
      notify(ctx, res.reason, 'warning');
    }
  });

  pi.on('agent_start', async (_event, ctx) => {
    agentRunning = true;
    updateStatus(ctx, currentMode, true);
  });

  pi.on('agent_end', async (_event, ctx) => {
    agentRunning = false;
    updateStatus(ctx, currentMode, false);
  });

  pi.on('before_agent_start', async (event, ctx) => {
    currentMode = resolveSessionMode(getBranchEntries(ctx), currentMode);
    const updated = injectModeSection(event?.systemPrompt || '', currentMode, ctx?.cwd || process.cwd());
    if (event && typeof event === 'object' && 'systemPrompt' in event) {
      return { systemPrompt: updated };
    }
    return { systemPrompt: updated };
  });
}
