#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const cursorHooks = require('./cursor-hooks');
const geminiHooks = require('./gemini-hooks');
const { probeAgents } = require('./probe-agents');

const ROOT = path.resolve(__dirname, '..');
const REPO_URL = 'https://github.com/jjongguet/open-rattle';
const REPO_SLUG = 'jjongguet/open-rattle';
const OPENCODE_SHIM_MARKER = '// Installed by open-rattle';
const NPX_CACHE_WARNING =
  'Installed from an ephemeral npx cache path; prefer cloning open-rattle to a permanent path for OpenCode.';

/**
 * SSOT mapping for direct, zero-binary rule-file installation targets.
 * Each entry maps a CLI target name to its source and destination relative paths.
 */
const RULE_TARGETS = {
  'agents-md': { source: 'AGENTS.md', dest: 'AGENTS.md' },
  'cursor-rules': {
    source: 'adapters/rules/cursor/open-rattle.mdc',
    dest: '.cursor/rules/open-rattle.mdc',
  },
  windsurf: {
    source: 'adapters/rules/windsurf/open-rattle.md',
    dest: '.windsurf/rules/open-rattle.md',
  },
  cline: {
    source: 'adapters/rules/cline/open-rattle.md',
    dest: '.clinerules/open-rattle.md',
  },
  'copilot-chat': {
    source: '.github/copilot-instructions.md',
    dest: '.github/copilot-instructions.md',
  },
  kiro: {
    source: 'adapters/rules/kiro/open-rattle.md',
    dest: '.kiro/steering/open-rattle.md',
  },
  'qoder-rules': {
    source: 'adapters/rules/qoder/open-rattle.md',
    dest: '.qoder/rules/open-rattle.md',
  },
  'antigravity-rules': {
    source: 'adapters/rules/antigravity/open-rattle.md',
    dest: '.agents/rules/open-rattle.md',
  },
  zed: { source: 'AGENTS.md', dest: 'AGENTS.md' },
};

/**
 * Copy-paste install commands for plugin-managed hosts (never mutate private plugin caches).
 */
const PLUGIN_COMMANDS = {
  claude: `/plugin marketplace add ${REPO_SLUG} && /plugin install open-rattle@open-rattle`,
  codex: `codex plugin marketplace add ${REPO_SLUG} && codex plugin add open-rattle@open-rattle`,
  omo: `git clone ${REPO_URL} ~/.local/share/open-rattle  # register pi-extension/ (OmO 5.0) or .opencode/plugins/`,
  pi: `git clone ${REPO_URL} ~/.local/share/open-rattle && pi --extension ~/.local/share/open-rattle/pi-extension`,
  hermes: `hermes plugins install ${REPO_SLUG} --enable`,
  copilot: `copilot plugin install ${REPO_SLUG}`,
  antigravity: `git clone ${REPO_URL} ~/.local/share/open-rattle && agy plugin install ~/.local/share/open-rattle`,
  goose: `git clone ${REPO_URL} ~/.local/share/open-rattle  # point Goose at plugin.json & skills/`,
};

const AUTO_RULE_ALIAS = {
  qoder: 'qoder-rules',
};

function getAvailableTargets() {
  return [
    'auto',
    'all',
    'cursor',
    'cursor-hooks',
    'gemini',
    'gemini-hooks',
    'opencode',
    ...Object.keys(RULE_TARGETS),
    ...Object.keys(PLUGIN_COMMANDS),
  ];
}

function getOpenCodePluginPath(scope = 'user', cwd = process.cwd(), env = process.env) {
  if (scope === 'project') {
    return path.resolve(cwd, '.opencode', 'plugins', 'open-rattle.js');
  }
  const xdgConfigHome =
    typeof env.XDG_CONFIG_HOME === 'string' && env.XDG_CONFIG_HOME.trim()
      ? env.XDG_CONFIG_HOME.trim()
      : path.join(os.homedir(), '.config');
  return path.join(xdgConfigHome, 'opencode', 'plugins', 'open-rattle.js');
}

function isEphemeralNpxPath(rootDir) {
  return (
    rootDir.includes('/_npx/') ||
    rootDir.includes('\\_npx\\') ||
    rootDir.endsWith('/_npx') ||
    rootDir.endsWith('\\_npx')
  );
}

function installOpenCodeTarget(opts) {
  const cwd = opts.cwd || process.cwd();
  const env = opts.env || process.env;
  const scope = opts.project ? 'project' : 'user';
  const dryRun = Boolean(opts.dryRun);
  const force = Boolean(opts.force);
  const srcPath = path.join(ROOT, '.opencode', 'plugins', 'open-rattle.mjs');
  const destPath = getOpenCodePluginPath(scope, cwd, env);

  if (!fs.existsSync(srcPath)) {
    return {
      status: 'error',
      agent: 'opencode',
      error: `SSOT source file missing: ${srcPath}`,
    };
  }

  if (path.resolve(srcPath) === path.resolve(destPath)) {
    return {
      status: 'unchanged',
      agent: 'opencode',
      source: srcPath,
      target: destPath,
      reason: 'source and destination are the same file',
    };
  }

  const exists = fs.existsSync(destPath);
  if (exists && !force) {
    return {
      status: 'skipped',
      agent: 'opencode',
      source: srcPath,
      target: destPath,
      reason: 'target already exists (use --force to overwrite)',
    };
  }

  const warning = isEphemeralNpxPath(ROOT) ? NPX_CACHE_WARNING : undefined;

  if (dryRun) {
    const dryRes = {
      status: 'dry-run',
      agent: 'opencode',
      scope,
      source: srcPath,
      target: destPath,
      would_overwrite: exists,
    };
    if (warning) dryRes.warning = warning;
    return dryRes;
  }

  const fileUrl = pathToFileURL(srcPath).href;
  const shimContent = `${OPENCODE_SHIM_MARKER}\nexport { default } from ${JSON.stringify(fileUrl)};\n`;
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, shimContent, 'utf8');

  const legacyPath = path.join(path.dirname(destPath), 'open-rattle.mjs');
  if (legacyPath !== destPath && fs.existsSync(legacyPath)) {
    try {
      const legacyStat = fs.lstatSync(legacyPath);
      if (legacyStat.isFile() && fs.readFileSync(legacyPath, 'utf8').includes(OPENCODE_SHIM_MARKER)) {
        fs.unlinkSync(legacyPath);
      }
    } catch {
      // ignore cleanup errors on legacy shim
    }
  }

  const res = {
    status: 'installed',
    agent: 'opencode',
    scope,
    source: srcPath,
    target: destPath,
    overwritten: exists,
  };
  if (warning) res.warning = warning;
  return res;
}

function installRuleTarget(agent, spec, opts) {
  const cwd = opts.cwd || process.cwd();
  const dryRun = Boolean(opts.dryRun);
  const force = Boolean(opts.force);
  const srcPath = path.join(ROOT, spec.source);
  const destPath = path.resolve(cwd, spec.dest);

  if (!fs.existsSync(srcPath)) {
    return {
      status: 'error',
      agent,
      error: `SSOT source file missing: ${srcPath}`,
    };
  }

  if (path.resolve(srcPath) === destPath) {
    return {
      status: 'unchanged',
      agent,
      source: srcPath,
      target: destPath,
      reason: 'source and destination are the same file',
    };
  }

  const exists = fs.existsSync(destPath);
  if (exists && !force) {
    return {
      status: 'skipped',
      agent,
      source: srcPath,
      target: destPath,
      reason: 'target already exists (use --force to overwrite)',
    };
  }

  if (dryRun) {
    return {
      status: 'dry-run',
      agent,
      source: srcPath,
      target: destPath,
      would_overwrite: exists,
    };
  }

  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.copyFileSync(srcPath, destPath);
  return {
    status: 'installed',
    agent,
    source: srcPath,
    target: destPath,
    overwritten: exists,
  };
}

function installCursorTarget(agent, opts) {
  const cwd = opts.cwd || process.cwd();
  const scope = opts.project ? 'project' : 'user';
  const dryRun = Boolean(opts.dryRun);
  const targetPath = cursorHooks.hooksPath(scope, cwd);

  if (dryRun) {
    return {
      status: 'dry-run',
      agent,
      scope,
      target: targetPath,
      would_overwrite: fs.existsSync(targetPath),
    };
  }

  const res = cursorHooks.install(scope, cwd);
  return {
    status: 'installed',
    agent,
    scope,
    target: res.path,
  };
}

function installGeminiTarget(agent, opts) {
  const cwd = opts.cwd || process.cwd();
  const env = opts.env || process.env;
  const scope = opts.project ? 'project' : 'user';
  const dryRun = Boolean(opts.dryRun);
  const targetPath = geminiHooks.settingsPath(scope, cwd, env);

  if (dryRun) {
    return {
      status: 'dry-run',
      agent,
      scope,
      target: targetPath,
      would_overwrite: fs.existsSync(targetPath),
    };
  }

  const res = geminiHooks.install(scope, cwd, env);
  return {
    status: 'installed',
    agent,
    scope,
    target: res.path,
  };
}

function runAllInstall(opts) {
  const cwd = opts.cwd || process.cwd();
  const env = opts.env || process.env;
  const scope = opts.project ? 'project' : 'user';
  const dryRun = Boolean(opts.dryRun);
  const force = Boolean(opts.force);
  const agents = probeAgents(opts.probeOpts || { env });
  const detected = agents.filter((agent) => agent.installed);
  const installed = [];
  const manual = [];

  for (const agent of detected) {
    if (agent.id === 'cursor') {
      installed.push(installCursorTarget('cursor', { cwd, project: opts.project, dryRun }));
    } else if (agent.id === 'gemini') {
      installed.push(installGeminiTarget('gemini', { cwd, env, project: opts.project, dryRun }));
    } else if (agent.id === 'opencode') {
      installed.push(installOpenCodeTarget({ cwd, env, project: opts.project, dryRun, force }));
    } else if (Object.prototype.hasOwnProperty.call(PLUGIN_COMMANDS, agent.id)) {
      manual.push({
        id: agent.id,
        name: agent.name,
        command: PLUGIN_COMMANDS[agent.id],
      });
    } else {
      const ruleId = AUTO_RULE_ALIAS[agent.id] || agent.id;
      if (Object.prototype.hasOwnProperty.call(RULE_TARGETS, ruleId)) {
        manual.push({
          id: agent.id,
          name: agent.name,
          command: `open-rattle install ${ruleId}`,
        });
      }
    }
  }

  return {
    mode: 'all',
    status: dryRun ? 'dry-run' : 'installed',
    scope,
    dry_run: dryRun,
    detected,
    installed,
    manual,
  };
}

function runAutoInspect(opts) {
  const cwd = opts.cwd || process.cwd();
  const scope = opts.project ? 'project' : 'user';
  const agents = probeAgents(opts.probeOpts || {});
  const detected = agents.filter((agent) => agent.installed);

  const actions = detected.map((agent) => {
    const ruleId = AUTO_RULE_ALIAS[agent.id] || agent.id;
    if (Object.prototype.hasOwnProperty.call(RULE_TARGETS, ruleId)) {
      return {
        id: agent.id,
        name: agent.name,
        type: 'rule',
        command: `open-rattle install ${ruleId}`,
        target: path.resolve(cwd, RULE_TARGETS[ruleId].dest),
        status: 'recommended',
      };
    }

    if (agent.id === 'cursor') {
      const flag = opts.project ? ' --project' : '';
      return {
        id: agent.id,
        name: agent.name,
        type: 'hooks',
        command: `open-rattle install cursor${flag}`,
        target: cursorHooks.hooksPath(scope, cwd),
        status: 'recommended',
      };
    }

    if (agent.id === 'gemini') {
      const flag = opts.project ? ' --project' : '';
      return {
        id: agent.id,
        name: agent.name,
        type: 'hooks',
        command: `open-rattle install gemini${flag}`,
        target: geminiHooks.settingsPath(scope, cwd, opts.env || process.env),
        status: 'recommended',
      };
    }

    if (agent.id === 'opencode') {
      const flag = opts.project ? ' --project' : '';
      return {
        id: agent.id,
        name: agent.name,
        type: 'plugin-shim',
        command: `open-rattle install opencode${flag}`,
        target: getOpenCodePluginPath(scope, cwd, opts.env || process.env),
        status: 'recommended',
      };
    }

    return {
      id: agent.id,
      name: agent.name,
      type: 'plugin',
      command: PLUGIN_COMMANDS[agent.id] || agent.install_cmd,
      status: 'manual',
    };
  });

  return {
    mode: 'auto',
    dry_run: Boolean(opts.dryRun),
    detected,
    actions,
  };
}

/**
 * Install open-rattle rules or Cursor hooks safely, or report copy-paste commands
 * for plugin-managed hosts and auto-detection.
 *
 * Contract:
 * - requires: target string (defaults to 'auto'), optional { cwd, project, dryRun, force, probeOpts }
 * - ensures: never overwrites existing rule files unless force === true; never mutates disk
 *   when dryRun === true or target is 'auto' or a plugin-managed host.
 * - invariant: plugin caches owned by external harnesses are never edited directly.
 */
function installAgent(target = 'auto', opts = {}) {
  const normalized = String(target || 'auto').trim().toLowerCase();

  if (normalized === 'all') {
    return runAllInstall(opts);
  }

  if (normalized === 'auto') {
    return runAutoInspect(opts);
  }

  if (normalized === 'cursor' || normalized === 'cursor-hooks') {
    return installCursorTarget(normalized, opts);
  }

  if (normalized === 'gemini' || normalized === 'gemini-hooks') {
    return installGeminiTarget(normalized, opts);
  }

  if (normalized === 'opencode') {
    return installOpenCodeTarget(opts);
  }

  if (Object.prototype.hasOwnProperty.call(RULE_TARGETS, normalized)) {
    return installRuleTarget(normalized, RULE_TARGETS[normalized], opts);
  }

  if (Object.prototype.hasOwnProperty.call(PLUGIN_COMMANDS, normalized)) {
    return {
      status: 'manual',
      agent: normalized,
      install_cmd: PLUGIN_COMMANDS[normalized],
    };
  }

  return {
    status: 'error',
    agent: normalized,
    error: `Unknown install target "${target}".`,
    available: getAvailableTargets(),
  };
}

function formatInstallResult(result) {
  if (result.mode === 'all') {
    const lines = [];
    if (result.detected.length === 0) {
      return 'No supported AI coding agents detected.\nRun `open-rattle detect` or `open-rattle install <target>`.';
    }
    if (result.installed.length > 0) {
      lines.push(result.dry_run ? '[dry-run] Would configure native hooks/shims:' : 'Configured native hooks/shims:');
      for (const item of result.installed) {
        const note = item.status === 'skipped' ? ` (skipped: ${item.reason})` : '';
        lines.push(`  [${item.status}] ${item.agent} -> ${item.target}${note}`);
      }
    } else {
      lines.push('No direct hook/shim agents detected for automatic user-scope setup.');
    }
    if (result.manual.length > 0) {
      lines.push('');
      lines.push('Additional detected agents (run these once inside each host):');
      for (const item of result.manual) {
        lines.push(`  ${item.name} (${item.id}):`);
        lines.push(`    ${item.command}`);
      }
    }
    return lines.join('\n');
  }

  if (result.mode === 'auto') {
    if (result.detected.length === 0) {
      return [
        'No supported AI coding agents detected.',
        `Available targets: ${getAvailableTargets().join(', ')}`,
      ].join('\n');
    }

    const lines = [
      `Detected ${result.detected.length} agent(s). No files were modified automatically.`,
      '',
      'Recommended install commands:',
    ];
    for (const action of result.actions) {
      const targetSuffix = action.target ? ` -> ${action.target}` : '';
      lines.push(`  [${action.type}] ${action.name} (${action.id})${targetSuffix}`);
      lines.push(`    ${action.command}`);
    }
    return lines.join('\n');
  }

  switch (result.status) {
    case 'installed': {
      const base = `Installed ${result.agent} -> ${result.target}${result.overwritten ? ' (overwritten)' : ''}`;
      return result.warning ? `${base}\nWarning: ${result.warning}` : base;
    }
    case 'dry-run': {
      const base = `[dry-run] Would install ${result.agent} -> ${result.target}${result.would_overwrite ? ' (overwrite)' : ''}`;
      return result.warning ? `${base}\nWarning: ${result.warning}` : base;
    }
    case 'skipped':
      return `Skipped ${result.agent}: ${result.target} (${result.reason})`;
    case 'unchanged':
      return `Unchanged ${result.agent}: ${result.target} (${result.reason})`;
    case 'manual':
      return [
        `${result.agent} is managed via its native plugin/extension flow (no files modified).`,
        `Run:`,
        `  ${result.install_cmd}`,
      ].join('\n');
    case 'error':
      return [
        `Error: ${result.error}`,
        result.available ? `Available targets: ${result.available.join(', ')}` : null,
      ]
        .filter(Boolean)
        .join('\n');
    default:
      return JSON.stringify(result, null, 2);
  }
}

function parseCliArgs(args) {
  let target = 'auto';
  let targetSet = false;
  let project = false;
  let dryRun = false;
  let force = false;
  let jsonOut = false;

  for (const arg of args) {
    if (arg === '--project') {
      project = true;
    } else if (arg === '--all') {
      target = 'all';
      targetSet = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--json') {
      jsonOut = true;
    } else if (!arg.startsWith('-') && !targetSet) {
      target = arg;
      targetSet = true;
    } else {
      throw new Error(`Unexpected argument "${arg}"`);
    }
  }

  return { target, project, dryRun, force, jsonOut };
}

function main() {
  const { target, project, dryRun, force, jsonOut } = parseCliArgs(process.argv.slice(2));
  const result = installAgent(target, { cwd: process.cwd(), project, dryRun, force });
  if (jsonOut) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    const stream = result.status === 'error' ? process.stderr : process.stdout;
    stream.write(`${formatInstallResult(result)}\n`);
  }
  process.exit(result.status === 'error' ? 1 : 0);
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(1);
  }
}

module.exports = {
  OPENCODE_SHIM_MARKER,
  RULE_TARGETS,
  PLUGIN_COMMANDS,
  getOpenCodePluginPath,
  installAgent,
  formatInstallResult,
};
