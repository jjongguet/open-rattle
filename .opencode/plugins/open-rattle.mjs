import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');
const SKILLS_DIR = path.join(REPO_ROOT, 'skills');
const COMMANDS_DIR = path.resolve(__dirname, '../command');

const {
  DEFAULT_MODE,
  RUNTIME_MODES,
  getDefaultMode,
  getQuietStartup,
  getHideStatus,
  normalizeMode,
  readModeFlag,
  writeModeFlag,
  writeDefaultMode,
  isDeactivationCommand,
} = require(path.join(REPO_ROOT, 'hooks/rattle-config.js'));

const {
  getRattleInstructions,
  filterSkillBodyForMode,
} = require(path.join(REPO_ROOT, 'hooks/rattle-instructions.js'));

const {
  evaluatePreTool,
} = require(path.join(REPO_ROOT, 'hooks/rattle-contract-guard.js'));

const {
  runContractCheck,
} = require(path.join(REPO_ROOT, 'hooks/rattle-ensures.js'));

const {
  parseCommandFile,
  parseSkillFile,
} = require('./open-rattle-frontmatter.cjs');

const SKILL_NAMES = [
  'open-rattle',
  'open-rattle-spec',
  'open-rattle-verify',
  'open-rattle-audit',
  'open-rattle-axioms',
  'open-rattle-help',
];

function getFlagPath() {
  const explicit =
    typeof process.env.OPEN_RATTLE_STATE_DIR === 'string' && process.env.OPEN_RATTLE_STATE_DIR.trim()
      ? process.env.OPEN_RATTLE_STATE_DIR.trim()
      : '';
  if (explicit) {
    return path.join(explicit, '.open-rattle-active');
  }
  const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(xdgConfig, 'opencode', '.open-rattle-active');
}

function readMode() {
  const flagPath = getFlagPath();
  const stored = readModeFlag(flagPath);
  const normalized = normalizeMode(stored);
  if (normalized) return normalized;
  const fallback = normalizeMode(getDefaultMode());
  return fallback || DEFAULT_MODE || 'full';
}

function writeMode(mode) {
  const normalized = normalizeMode(mode);
  if (!normalized) {
    throw new Error(`Invalid open-rattle mode: ${mode}`);
  }
  const flagPath = getFlagPath();
  fs.mkdirSync(path.dirname(flagPath), { recursive: true });
  writeModeFlag(flagPath, normalized);
  return normalized;
}

function isRuntimeMode(mode) {
  const allowed = Array.isArray(RUNTIME_MODES) && RUNTIME_MODES.length > 0
    ? RUNTIME_MODES
    : ['lite', 'full', 'strict', 'off'];
  return allowed.includes(mode);
}

function loadSkills() {
  const skills = [];
  for (const name of SKILL_NAMES) {
    const skillPath = path.join(SKILLS_DIR, name, 'SKILL.md');
    if (!fs.existsSync(skillPath)) continue;
    const parsed = parseSkillFile(skillPath);
    skills.push({
      id: parsed.name || name,
      name: parsed.name || name,
      description: parsed.description,
      content: parsed.body,
      body: parsed.body,
      filePath: skillPath,
    });
  }
  return skills;
}

function loadCommands() {
  const commands = [];
  for (const name of SKILL_NAMES) {
    const commandPath = path.join(COMMANDS_DIR, `${name}.md`);
    if (fs.existsSync(commandPath)) {
      const parsed = parseCommandFile(commandPath);
      commands.push({
        name: parsed.name || name,
        description: parsed.description,
        template: parsed.template,
        argumentHint: parsed.argumentHint,
        filePath: commandPath,
      });
      continue;
    }

    const skillPath = path.join(SKILLS_DIR, name, 'SKILL.md');
    if (fs.existsSync(skillPath)) {
      const parsed = parseSkillFile(skillPath);
      commands.push({
        name: parsed.name || name,
        description: parsed.description,
        template: parsed.body,
        argumentHint: parsed.argumentHint,
        filePath: skillPath,
      });
    }
  }
  return commands;
}

function stripBypassHint(msg) {
  return String(msg || '').replace(/\s*\(bypass:\s*OPEN_RATTLE_BYPASS=1\)/gi, '');
}

function applyModeCommand(rawArgs) {
  const text = String(rawArgs || '').trim();
  if (text && isDeactivationCommand(text)) {
    return {
      action: 'switch',
      mode: writeMode('off'),
      message: 'open-rattle mode switched to: off',
    };
  }
  const tokens = text.length > 0 ? text.split(/\s+/) : [];

  if (tokens.length === 0) {
    const current = readMode();
    if (current === 'off') {
      const restored = normalizeMode(getDefaultMode()) || DEFAULT_MODE || 'full';
      return {
        action: 'switch',
        mode: writeMode(restored),
        message: `open-rattle mode activated: ${restored}`,
      };
    }
    return {
      action: 'status',
      mode: current,
      message: `open-rattle mode is currently: ${current}`,
    };
  }

  const head = tokens[0].toLowerCase();
  if (head === 'default') {
    const target = normalizeMode(tokens[1]);
    if (!target || !isRuntimeMode(target)) {
      return {
        action: 'error',
        mode: readMode(),
        message: `Usage: /open-rattle default <lite|full|strict|off>`,
      };
    }
    try {
      writeDefaultMode(target);
    } catch (err) {
      const code = err && err.code ? ` (${err.code})` : '';
      return {
        action: 'error',
        mode: readMode(),
        message: `Failed to save open-rattle default mode${code}: ${err ? err.message : 'unknown error'}`,
      };
    }
    return {
      action: 'default',
      mode: target,
      message: `open-rattle default mode set to: ${target}`,
    };
  }

  if (head === 'status') {
    const current = readMode();
    return {
      action: 'status',
      mode: current,
      message: `open-rattle mode is currently: ${current}`,
    };
  }

  const target = normalizeMode(head);
  if (target && isRuntimeMode(target)) {
    return {
      action: 'switch',
      mode: writeMode(target),
      message: `open-rattle mode switched to: ${target}`,
    };
  }

  return {
    action: 'noop',
    mode: readMode(),
    message: null,
  };
}

function buildContextPayload(cwd) {
  const mode = readMode();
  if (mode === 'off') return '';
  const instructions = getRattleInstructions(mode, cwd || process.cwd());
  return instructions ? String(instructions).trim() : '';
}

function formatContractCheckFailure(res) {
  const parts = [];
  if (res?.contract_status === 'open') {
    parts.push('contract status is still "open"');
  }
  if (Array.isArray(res?.unmet_checks) && res.unmet_checks.length > 0) {
    parts.push(`unmet checks: ${res.unmet_checks.join(', ')}`);
  }
  if (Array.isArray(res?.open_goals) && res.open_goals.length > 0) {
    const goals = res.open_goals.map((g) => (typeof g === 'string' ? g : g?.id || g?.name || JSON.stringify(g)));
    parts.push(`open goals: ${goals.join(', ')}`);
  }
  if (Array.isArray(res?.immutable_violations) && res.immutable_violations.length > 0) {
    const items = res.immutable_violations.map((v) =>
      typeof v === 'string' ? v : v?.filePath || v?.reason || JSON.stringify(v)
    );
    parts.push(`immutable path violation(s): ${items.join(', ')}`);
  }
  if (Array.isArray(res?.results)) {
    const failed = res.results.filter((r) => r && !r.ok);
    if (failed.length > 0) {
      parts.push(`failed ensures: ${failed.map((r) => r.name || r.cmd).join(', ')}`);
    }
  }
  const detail = parts.length > 0 ? parts.join('; ') : `${res?.failed || 0} failed`;
  return `open-rattle check FAILED (${detail})`;
}

const RATTLE_MARKER = 'OPEN-RATTLE MODE ACTIVE';

function hasRattleInstructions(entries) {
  return entries.some((entry) =>
    typeof entry === 'string'
      ? entry.includes(RATTLE_MARKER)
      : typeof entry?.text === 'string' && entry.text.includes(RATTLE_MARKER)
  );
}

function appendInstructionsToOutput(output, instructions) {
  if (!instructions) return;
  if (Array.isArray(output?.system)) {
    if (!hasRattleInstructions(output.system)) {
      output.system.push(instructions);
    }
  } else if (Array.isArray(output?.messages)) {
    output.messages.push({ role: 'system', content: instructions });
  } else if (output && typeof output === 'object') {
    if (typeof output.system === 'string') {
      if (!output.system.includes(RATTLE_MARKER)) {
        output.system = `${output.system}\n\n${instructions}`;
      }
    } else if (typeof output.instructions === 'string') {
      if (!output.instructions.includes(RATTLE_MARKER)) {
        output.instructions = `${output.instructions}\n\n${instructions}`;
      }
    } else {
      output.system = [instructions];
    }
  }
}

export default {
  id: 'open-rattle',

  async setup(ctx) {
    if (!ctx) return;
    const baseDir = ctx.directory || ctx.worktree || process.cwd();

    const skills = loadSkills();
    const commands = loadCommands();

    if (typeof ctx.skills?.register === 'function') {
      for (const skill of skills) {
        const mode = readMode();
        const body = skill.name === 'open-rattle' && mode !== 'off'
          ? filterSkillBodyForMode(skill.body, mode)
          : skill.body;
        await ctx.skills.register({
          name: skill.name,
          description: skill.description,
          content: body,
        });
      }
    } else if (typeof ctx.skill?.register === 'function') {
      for (const skill of skills) {
        const mode = readMode();
        const body = skill.name === 'open-rattle' && mode !== 'off'
          ? filterSkillBodyForMode(skill.body, mode)
          : skill.body;
        await ctx.skill.register({
          name: skill.name,
          description: skill.description,
          content: body,
        });
      }
    }

    const registerCommand =
      typeof ctx.commands?.register === 'function'
        ? ctx.commands.register.bind(ctx.commands)
        : typeof ctx.command?.register === 'function'
          ? ctx.command.register.bind(ctx.command)
          : null;

    if (registerCommand) {
      for (const cmd of commands) {
        await registerCommand({
          name: cmd.name,
          description: cmd.description,
          template: cmd.template,
          execute: cmd.name === 'open-rattle'
            ? async (args) => applyModeCommand(args)
            : undefined,
        });
      }
    }

    const hookFn =
      typeof ctx.session?.hook === 'function'
        ? ctx.session.hook.bind(ctx.session)
        : null;

    if (hookFn) {
      const addRuleset = async (input, output) => {
        const mode = readMode();
        if (mode === 'off') return;
        const instructions = getRattleInstructions(mode, input?.cwd || baseDir);
        if (!instructions) return;
        const text = String(instructions).trim();
        if (Array.isArray(output?.system)) {
          if (!hasRattleInstructions(output.system)) {
            output.system.push({ type: 'text', text });
          }
        } else {
          appendInstructionsToOutput(output, text);
        }
      };

      const runIdleCheck = async (input) => {
        try {
          const mode = readMode();
          if (mode === 'off') return;
          const res = runContractCheck(input?.cwd || baseDir);
          if (!res || !res.hasContract || res.ok) return;
          if (typeof ctx.log === 'function') {
            ctx.log(formatContractCheckFailure(res));
          }
        } catch {
          // Non-fatal: idle contract checks must not crash OpenCode.
        }
      };

      await hookFn('context', addRuleset);
      await hookFn('compaction', addRuleset);
      await hookFn('generate', addRuleset);
      try {
        await hookFn('idle', runIdleCheck);
      } catch {
        // Host may not support the 'idle' session hook event.
      }
      try {
        await hookFn('prompt', async (input) => {
          const text = typeof input?.prompt === 'string'
            ? input.prompt
            : typeof input?.text === 'string'
              ? input.text
              : '';
          if (text && isDeactivationCommand(text)) {
            writeMode('off');
            if (typeof ctx.log === 'function') {
              ctx.log('open-rattle mode switched to: off');
            }
          }
        });
      } catch {
        // Host may not support the 'prompt' session hook event.
      }
    }

    if (typeof ctx.command?.hook === 'function') {
      try {
        await ctx.command.hook('command.execute.before', async (input) => {
          const commandName = String(input?.command || '').replace(/^\//, '').trim().toLowerCase();
          const rawArgs = String(input?.arguments || input?.args || '').trim();
          if (commandName === 'open-rattle') {
            const result = applyModeCommand(rawArgs);
            if (result.message && typeof ctx.log === 'function') {
              ctx.log(result.message);
            }
            return;
          }
          const rawText = [commandName, rawArgs].filter(Boolean).join(' ').trim();
          if (rawText && isDeactivationCommand(rawText)) {
            writeMode('off');
            if (typeof ctx.log === 'function') {
              ctx.log('open-rattle mode switched to: off');
            }
          }
        });
      } catch {
        // Host may not support command.execute.before in V2 setup.
      }
    }

    if (typeof ctx.tool?.hook === 'function') {
      await ctx.tool.hook('tool.execute.before', async (input, output) => {
        const mode = readMode();
        if (mode === 'off') return;

        const res = evaluatePreTool(
          {
            tool_name: input?.tool,
            tool_input: output?.args ?? input?.args,
            cwd: input?.cwd || baseDir,
          },
          mode
        );

        if (res?.action === 'deny') {
          throw new Error(stripBypassHint(res.reason) || 'Blocked by open-rattle contract guard.');
        }

        if (res?.action === 'warn' && typeof ctx.log === 'function') {
          ctx.log(stripBypassHint(res.reason) || 'open-rattle contract guard warning.');
        }
      });
    }

    if (!getQuietStartup() && !getHideStatus() && typeof ctx.log === 'function') {
      ctx.log(`open-rattle active (mode: ${readMode()})`);
    }
  },

  async server({ client, directory, worktree } = {}) {
    const baseDir = directory || worktree || process.cwd();
    return {
      async config(cfg) {
        if (!cfg || typeof cfg !== 'object') return;
        cfg.command = cfg.command || {};
        for (const cmd of loadCommands()) {
          cfg.command[cmd.name] = {
            description: cmd.description,
            template: cmd.template,
          };
        }

        cfg.skills = cfg.skills || {};
        const paths = Array.isArray(cfg.skills.paths) ? cfg.skills.paths : [];
        if (!paths.includes(SKILLS_DIR)) {
          paths.push(SKILLS_DIR);
        }
        cfg.skills.paths = paths;
      },

      async 'experimental.chat.system.transform'(input, output) {
        const instructions = buildContextPayload(input?.cwd || baseDir);
        if (!instructions) return;
        appendInstructionsToOutput(output, instructions);
      },

      async 'command.execute.before'(input) {
        const commandName = String(input?.command || '').replace(/^\//, '').trim().toLowerCase();
        const rawArgs = String(input?.arguments || input?.args || '').trim();

        if (commandName === 'open-rattle') {
          const result = applyModeCommand(rawArgs);
          if (client?.app?.log && result.message) {
            await client.app.log({
              body: {
                service: 'open-rattle',
                level: result.action === 'error' ? 'warn' : 'info',
                message: result.message,
              },
            });
          }
          return;
        }

        const rawText = [commandName, rawArgs].filter(Boolean).join(' ').trim();
        if (rawText && isDeactivationCommand(rawText)) {
          writeMode('off');
        }
      },

      async 'tool.execute.before'(input, output) {
        const mode = readMode();
        if (mode === 'off') return;

        const res = evaluatePreTool(
          {
            tool_name: input?.tool,
            tool_input: output?.args ?? input?.args,
            cwd: input?.cwd || baseDir,
          },
          mode
        );

        if (res && res.action === 'deny') {
          throw new Error(stripBypassHint(res.reason) || 'Blocked by open-rattle contract guard.');
        }

        if (res && res.action === 'warn' && client?.app?.log) {
          await client.app.log({
            body: {
              service: 'open-rattle',
              level: 'warn',
              message: stripBypassHint(res.reason) || 'open-rattle contract guard warning.',
            },
          });
        }
      },

      async event({ event } = {}) {
        if (event?.type !== 'session.idle') return;
        try {
          const mode = readMode();
          if (mode === 'off') return;
          const res = runContractCheck(event?.properties?.cwd || baseDir);
          if (!res || !res.hasContract || res.ok) return;
          if (client?.app?.log) {
            await client.app.log({
              body: {
                service: 'open-rattle',
                level: 'warn',
                message: formatContractCheckFailure(res),
              },
            });
          }
        } catch {
          // Non-fatal: idle contract checks must not crash OpenCode.
        }
      },
    };
  },
};
