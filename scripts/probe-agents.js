#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO_URL = 'https://github.com/jjongguet/open-rattle';
const REPO_SLUG = 'jjongguet/open-rattle';

/**
 * Pure catalog of supported AI coding agents probed on macOS, Linux, and Windows.
 *
 * Contract:
 * - requires: none (static spec array)
 * - invariant: every entry has a unique id, non-empty name, honest Day-1 zero-404
 *   install_cmd (no unpublished npm package as primary), and boolean native_install_supported.
 */
const AGENT_SPECS = [
  {
    id: 'claude',
    name: 'Claude Code',
    envVars: ['CLAUDE_CONFIG_DIR', 'CLAUDECODE'],
    configDirs: ({ home, env }) => [path.join(home, '.claude'), env.CLAUDE_CONFIG_DIR],
    binaries: ['claude'],
    native_install_supported: false,
    install_cmd: `/plugin marketplace add ${REPO_SLUG} && /plugin install open-rattle@open-rattle`,
  },
  {
    id: 'codex',
    name: 'OpenAI Codex',
    envVars: ['CODEX_HOME'],
    configDirs: ({ home, env }) => [path.join(home, '.codex'), env.CODEX_HOME],
    binaries: ['codex'],
    native_install_supported: false,
    install_cmd: `codex plugin marketplace add ${REPO_SLUG} && codex plugin add open-rattle@open-rattle`,
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    envVars: ['OPENCODE_CONFIG_DIR'],
    configDirs: ({ home, xdg, env }) => [
      path.join(home, '.config', 'opencode'),
      path.join(xdg, 'opencode'),
      env.OPENCODE_CONFIG_DIR,
    ],
    binaries: ['opencode'],
    native_install_supported: false,
    install_cmd: `git clone ${REPO_URL} ~/.local/share/open-rattle && mkdir -p ~/.config/opencode/plugins && cp -r ~/.local/share/open-rattle/.opencode/plugins/* ~/.config/opencode/plugins/`,
  },
  {
    id: 'omo',
    name: 'Oh-My-OpenCode',
    envVars: ['OMO_HOME'],
    configDirs: ({ home, xdg, env }) => [
      path.join(home, '.omo'),
      path.join(home, '.config', 'opencode', 'oh-my-opencode.json'),
      path.join(home, '.config', 'opencode', 'oh-my-opencode-slim.json'),
      path.join(xdg, 'opencode', 'oh-my-opencode.json'),
      env.OMO_HOME,
    ],
    binaries: ['omo', 'oh-my-opencode'],
    native_install_supported: false,
    install_cmd: `git clone ${REPO_URL} ~/.local/share/open-rattle  # register pi-extension/ (OmO 5.0) or .opencode/plugins/`,
  },
  {
    id: 'pi',
    name: 'Pi / omp',
    envVars: ['PI_CODING_AGENT_DIR'],
    configDirs: ({ home, env }) => [
      path.join(home, '.pi'),
      path.join(home, '.omp'),
      env.PI_CODING_AGENT_DIR,
    ],
    binaries: ['pi', 'omp'],
    native_install_supported: false,
    install_cmd: `git clone ${REPO_URL} ~/.local/share/open-rattle && pi --extension ~/.local/share/open-rattle/pi-extension`,
  },
  {
    id: 'hermes',
    name: 'Hermes Agent',
    envVars: ['HERMES_HOME'],
    configDirs: ({ home, env }) => [path.join(home, '.hermes'), env.HERMES_HOME],
    binaries: ['hermes'],
    native_install_supported: false,
    install_cmd: `hermes plugins install ${REPO_SLUG} --enable`,
  },
  {
    id: 'cursor',
    name: 'Cursor',
    envVars: [],
    configDirs: ({ home, platform }) => [
      path.join(home, '.cursor'),
      platform === 'darwin' ? '/Applications/Cursor.app' : null,
    ],
    binaries: ['cursor', 'cursor-agent'],
    native_install_supported: true,
    install_cmd: 'open-rattle install cursor',
  },
  {
    id: 'gemini',
    name: 'Gemini CLI',
    envVars: ['GEMINI_CLI_HOME'],
    configDirs: ({ home, env }) => [path.join(home, '.gemini'), env.GEMINI_CLI_HOME],
    binaries: ['gemini'],
    native_install_supported: false,
    install_cmd: `gemini extensions install ${REPO_URL}`,
  },
  {
    id: 'copilot',
    name: 'GitHub Copilot CLI',
    envVars: [],
    configDirs: ({ home, xdg }) => [
      path.join(home, '.copilot'),
      path.join(home, '.config', 'github-copilot'),
      path.join(xdg, 'github-copilot'),
    ],
    binaries: ['copilot'],
    native_install_supported: false,
    install_cmd: `copilot plugin install ${REPO_SLUG}`,
  },
  {
    id: 'antigravity',
    name: 'Antigravity CLI/IDE',
    envVars: [],
    configDirs: ({ home, platform }) => [
      path.join(home, '.gemini', 'antigravity-cli'),
      path.join(home, '.antigravity'),
      platform === 'darwin' ? '/Applications/Antigravity.app' : null,
    ],
    binaries: ['agy', 'antigravity'],
    native_install_supported: false,
    install_cmd: `agy plugin install ${REPO_SLUG}`,
  },
  {
    id: 'windsurf',
    name: 'Windsurf',
    envVars: [],
    configDirs: ({ home, platform }) => [
      path.join(home, '.codeium', 'windsurf'),
      path.join(home, '.windsurf'),
      platform === 'darwin' ? '/Applications/Windsurf.app' : null,
    ],
    binaries: ['windsurf'],
    native_install_supported: true,
    install_cmd: 'open-rattle install windsurf',
  },
  {
    id: 'cline',
    name: 'Cline',
    envVars: [],
    configDirs: ({ home }) => [path.join(home, '.cline'), path.join(home, '.clinerules')],
    binaries: ['cline'],
    native_install_supported: true,
    install_cmd: 'open-rattle install cline',
  },
  {
    id: 'kiro',
    name: 'Kiro',
    envVars: [],
    configDirs: ({ home, platform }) => [
      path.join(home, '.kiro'),
      platform === 'darwin' ? '/Applications/Kiro.app' : null,
    ],
    binaries: ['kiro'],
    native_install_supported: true,
    install_cmd: 'open-rattle install kiro',
  },
  {
    id: 'qoder',
    name: 'Qoder',
    envVars: ['QODER_CONFIG_DIR'],
    configDirs: ({ home, env, platform }) => [
      path.join(home, '.qoder'),
      env.QODER_CONFIG_DIR,
      platform === 'darwin' ? '/Applications/Qoder.app' : null,
    ],
    binaries: ['qoder'],
    native_install_supported: true,
    install_cmd: 'open-rattle install qoder-rules',
  },
  {
    id: 'zed',
    name: 'Zed',
    envVars: [],
    configDirs: ({ home, xdg, platform }) => [
      path.join(home, '.config', 'zed'),
      path.join(xdg, 'zed'),
      platform === 'darwin' ? '/Applications/Zed.app' : null,
    ],
    binaries: ['zed'],
    native_install_supported: true,
    install_cmd: 'open-rattle install zed',
  },
  {
    id: 'goose',
    name: 'Goose',
    envVars: ['GOOSE_HOME'],
    configDirs: ({ home, xdg, env }) => [
      path.join(home, '.config', 'goose'),
      path.join(xdg, 'goose'),
      env.GOOSE_HOME,
    ],
    binaries: ['goose'],
    native_install_supported: false,
    install_cmd: `git clone ${REPO_URL} ~/.local/share/open-rattle  # point Goose at plugin.json & skills/`,
  },
];

function defaultExists(targetPath) {
  try {
    fs.accessSync(targetPath, fs.constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function defaultExecutableExists(targetPath, platform) {
  try {
    const stat = fs.statSync(targetPath);
    if (!stat.isFile()) {
      return false;
    }
    const mode = platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK;
    fs.accessSync(targetPath, mode);
    return true;
  } catch {
    return false;
  }
}

function getPathDirs(env, platform) {
  const pathVal = env.PATH || env.Path || '';
  if (typeof pathVal !== 'string' || !pathVal.trim()) {
    return [];
  }
  const delim = platform === 'win32' ? ';' : path.delimiter;
  return pathVal
    .split(delim)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function getBinaryCandidates(dir, binName, env, platform) {
  if (platform !== 'win32') {
    return [path.join(dir, binName)];
  }
  const pathext = typeof env.PATHEXT === 'string' && env.PATHEXT.trim()
    ? env.PATHEXT.split(';').map((ext) => ext.trim()).filter(Boolean)
    : ['.EXE', '.CMD', '.BAT', '.COM'];
  const lower = binName.toLowerCase();
  if (pathext.some((ext) => lower.endsWith(ext.toLowerCase()))) {
    return [path.join(dir, binName)];
  }
  return [
    path.join(dir, binName),
    ...pathext.map((ext) => path.join(dir, `${binName}${ext.toLowerCase()}`)),
  ];
}

/**
 * Probe installed AI coding agents without spawning any shells or mutating disk.
 *
 * Contract:
 * - requires: optional opts { env, homeDir, pathDirs, existsFn, platform }
 * - ensures: returns an Array of AGENT_SPECS.length objects with exact keys:
 *   { id, name, installed, evidence, install_cmd, native_install_supported }
 * - invariant: strictly read-only; no shell interpolation or network calls.
 */
function probeAgents(opts = {}) {
  const env = opts.env || process.env;
  const platform = opts.platform || process.platform;
  const home = opts.homeDir || env.HOME || env.USERPROFILE || os.homedir();
  const xdg =
    typeof env.XDG_CONFIG_HOME === 'string' && env.XDG_CONFIG_HOME.trim()
      ? env.XDG_CONFIG_HOME.trim()
      : path.join(home, '.config');
  const pathDirs = Array.isArray(opts.pathDirs) ? opts.pathDirs : getPathDirs(env, platform);
  const hasCustomExists = typeof opts.existsFn === 'function';
  const dirExists = hasCustomExists ? opts.existsFn : defaultExists;
  const binExists = hasCustomExists
    ? opts.existsFn
    : (candidate) => defaultExecutableExists(candidate, platform);

  const ctx = { home, xdg, env, platform };

  return AGENT_SPECS.map((spec) => {
    const evidence = [];
    const seen = new Set();

    const addEvidence = (item) => {
      if (item && !seen.has(item)) {
        seen.add(item);
        evidence.push(item);
      }
    };

    for (const varName of spec.envVars) {
      const value = env[varName];
      if (typeof value === 'string' && value.trim().length > 0) {
        addEvidence(`env:${varName}`);
      }
    }

    const dirs = spec.configDirs(ctx);
    for (const dir of dirs) {
      if (typeof dir !== 'string' || !dir.trim()) {
        continue;
      }
      if (dirExists(dir)) {
        addEvidence(`path:${dir}`);
      }
    }

    for (const binName of spec.binaries) {
      let found = false;
      for (const dir of pathDirs) {
        const candidates = getBinaryCandidates(dir, binName, env, platform);
        for (const candidate of candidates) {
          if (binExists(candidate)) {
            addEvidence(`bin:${candidate}`);
            found = true;
            break;
          }
        }
        if (found) {
          break;
        }
      }
    }

    return {
      id: spec.id,
      name: spec.name,
      installed: evidence.length > 0,
      evidence,
      install_cmd: spec.install_cmd,
      native_install_supported: spec.native_install_supported,
    };
  });
}

/**
 * Format probeAgents() output as a human-readable CLI summary.
 */
function formatDetectedAgents(agents) {
  const detected = agents.filter((agent) => agent.installed);
  if (detected.length === 0) {
    return 'No supported AI coding agents detected.\nRun `open-rattle install <target>` to install rule files or Cursor hooks.';
  }

  const idWidth = Math.max(...detected.map((agent) => agent.id.length), 5);
  const nameWidth = Math.max(...detected.map((agent) => agent.name.length), 5);

  const lines = [
    `Detected ${detected.length} of ${agents.length} supported AI coding agents:`,
    '',
  ];

  for (const agent of detected) {
    const modeTag = agent.native_install_supported ? '[direct]' : '[plugin]';
    lines.push(
      `  ${agent.id.padEnd(idWidth)}  ${agent.name.padEnd(nameWidth)}  ${modeTag}  ${agent.evidence[0]}`
    );
    lines.push(`  ${' '.repeat(idWidth)}  install: ${agent.install_cmd}`);
  }

  return lines.join('\n');
}

function main() {
  const jsonOut = process.argv.includes('--json');
  const agents = probeAgents();
  if (jsonOut) {
    process.stdout.write(`${JSON.stringify(agents, null, 2)}\n`);
    return;
  }
  process.stdout.write(`${formatDetectedAgents(agents)}\n`);
}

if (require.main === module) {
  main();
}

module.exports = {
  AGENT_SPECS,
  probeAgents,
  formatDetectedAgents,
};
