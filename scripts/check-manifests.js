#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const openclaw = require('./build-openclaw-skills');

const ROOT = path.resolve(__dirname, '..');

const JSON_MANIFESTS = [
  '.version-bump.json',
  '.claude-plugin/plugin.json',
  '.claude-plugin/marketplace.json',
  '.codex-plugin/plugin.json',
  '.agents/plugins/marketplace.json',
  '.github/plugin/plugin.json',
  '.github/plugin/marketplace.json',
  '.devin-plugin/plugin.json',
  '.grok-plugin/marketplace.json',
  '.kimi-plugin/plugin.json',
  '.qoder-plugin/plugin.json',
  '.antigravity-plugin/plugin.json',
  '.cursor-plugin/plugin.json',
  '.muse-plugin/plugin.json',
  '.muse-plugin/marketplace.json',
  'gemini-extension.json',
  'plugin.json',
  'skills/plugin.json',
  'package.json',
  'pi-extension/package.json',
  'hooks.json',
  'hooks/claude-codex-hooks.json',
  'hooks/copilot-hooks.json',
  'hooks/cursor-hooks.json',
  'hooks/gemini-hooks.json',
  'hooks/qoder-hooks.json',
];

const COMMAND_NAMES = [
  'open-rattle',
  'open-rattle-spec',
  'open-rattle-verify',
  'open-rattle-audit',
  'open-rattle-axioms',
  'open-rattle-help',
];

const NON_GEMINI_PLUGIN_MANIFESTS = new Set([
  '.github/plugin/plugin.json',
  '.github/plugin/marketplace.json',
  'plugin.json',
]);

const REQUIRED_PACKAGE_FILES = [
  '.claude-plugin/plugin.json',
  '.claude-plugin/marketplace.json',
  '.codex-plugin/',
  '.agents/',
  '.github/plugin/',
  '.devin-plugin/',
  '.grok-plugin/',
  '.kimi-plugin/',
  '.openclaw/',
  'gemini-extension.json',
  'plugin.json',
];

function extractMethodBody(source, signatureRe) {
  const match = signatureRe.exec(source);
  if (!match) return null;
  const openBrace = source.indexOf('{', match.index + match[0].length - 1);
  if (openBrace === -1) return null;
  let depth = 0;
  let i = openBrace;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '/' && next === '/') {
      const nl = source.indexOf('\n', i + 2);
      i = nl === -1 ? source.length : nl + 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end === -1 ? source.length : end + 2;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i += 1;
      while (i < source.length) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return source.slice(openBrace + 1, i);
      }
    }
    i += 1;
  }
  return null;
}

function isGeminiCommandsDir(rawRef) {
  if (typeof rawRef !== 'string') return false;
  const normalized = rawRef.trim().replace(/^\.\//, '').replace(/\/+$/, '');
  return normalized === 'commands';
}

function checkNonGeminiCommands(obj, manifestRel, errors, prefix = '') {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
  if (!Object.prototype.hasOwnProperty.call(obj, 'commands')) return;
  const val = obj.commands;
  const label = prefix ? `${prefix}.commands` : 'commands';
  if (typeof val === 'string' && isGeminiCommandsDir(val)) {
    errors.push(`${manifestRel}: ${label} must not point to "commands/" (Gemini .toml directory)`);
  } else if (Array.isArray(val)) {
    val.forEach((item, idx) => {
      if (isGeminiCommandsDir(item)) {
        errors.push(`${manifestRel}: ${label}[${idx}] must not point to "commands/" (Gemini .toml directory)`);
      }
    });
  }
}

const PATH_KEYS = ['hooks', 'skills', 'commands', 'rules', 'main', 'contextFileName', 'systemPromptPath'];

function readNormalized(fullPath) {
  return fs.readFileSync(fullPath, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

function hasProvidesHook(yamlText, hookName) {
  const lines = yamlText.split('\n');
  let inSection = false;
  for (const line of lines) {
    if (/^provides_hooks:\s*$/.test(line)) {
      inSection = true;
      continue;
    }
    if (inSection) {
      const itemMatch = line.match(/^\s+-\s+(\S+)\s*$/);
      if (itemMatch) {
        if (itemMatch[1] === hookName) return true;
        continue;
      }
      if (line.trim() === '' || /^\s*#/.test(line)) {
        continue;
      }
      break;
    }
  }
  return false;
}

function isInsideRoot(resolvedPath, rootDir) {
  const rel = path.relative(rootDir, resolvedPath);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function checkReferencedPath(manifestRel, fieldName, rawRef, baseDir, rootDir, errors) {
  if (typeof rawRef !== 'string' || !rawRef.trim()) {
    errors.push(`${manifestRel}: ${fieldName} entry must be a non-empty string`);
    return;
  }
  const ref = rawRef.trim();
  if (path.isAbsolute(ref)) {
    errors.push(`${manifestRel}: ${fieldName} must be a relative path, got "${ref}"`);
    return;
  }
  const resolved = path.resolve(baseDir, ref);
  if (!isInsideRoot(resolved, rootDir)) {
    errors.push(`${manifestRel}: ${fieldName} path "${ref}" escapes repository root`);
    return;
  }
  if (!fs.existsSync(resolved)) {
    errors.push(`${manifestRel}: missing path referenced by ${fieldName}: "${ref}"`);
  }
}

function collectObjectPaths(obj, manifestRel, baseDir, rootDir, errors, prefix = '') {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return;
  }

  for (const key of PATH_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) {
      continue;
    }
    const val = obj[key];
    const label = prefix ? `${prefix}.${key}` : key;
    if (typeof val === 'string') {
      checkReferencedPath(manifestRel, label, val, baseDir, rootDir, errors);
    } else if (Array.isArray(val)) {
      val.forEach((item, idx) => {
        if (typeof item === 'string') {
          checkReferencedPath(manifestRel, `${label}[${idx}]`, item, baseDir, rootDir, errors);
        }
      });
    }
  }

  if (Object.prototype.hasOwnProperty.call(obj, 'bin')) {
    const label = prefix ? `${prefix}.bin` : 'bin';
    if (typeof obj.bin === 'string') {
      checkReferencedPath(manifestRel, label, obj.bin, baseDir, rootDir, errors);
    } else if (obj.bin && typeof obj.bin === 'object' && !Array.isArray(obj.bin)) {
      for (const [cmd, target] of Object.entries(obj.bin)) {
        if (typeof target === 'string') {
          checkReferencedPath(manifestRel, `${label}.${cmd}`, target, baseDir, rootDir, errors);
        }
      }
    }
  }

  if (obj.pi && typeof obj.pi === 'object' && !Array.isArray(obj.pi)) {
    for (const subKey of ['extensions', 'skills']) {
      const val = obj.pi[subKey];
      const label = prefix ? `${prefix}.pi.${subKey}` : `pi.${subKey}`;
      if (typeof val === 'string') {
        checkReferencedPath(manifestRel, label, val, baseDir, rootDir, errors);
      } else if (Array.isArray(val)) {
        val.forEach((item, idx) => {
          checkReferencedPath(manifestRel, `${label}[${idx}]`, item, baseDir, rootDir, errors);
        });
      }
    }
  }

  if (
    obj.capabilities &&
    typeof obj.capabilities === 'object' &&
    Array.isArray(obj.capabilities.skills)
  ) {
    obj.capabilities.skills.forEach((entry, idx) => {
      if (entry && typeof entry === 'object' && typeof entry.path === 'string') {
        const label = prefix
          ? `${prefix}.capabilities.skills[${idx}].path`
          : `capabilities.skills[${idx}].path`;
        checkReferencedPath(manifestRel, label, entry.path, baseDir, rootDir, errors);
      }
    });
  }
}

function checkManifests(rootDir = ROOT) {
  const errors = [];

  // 1. Validate JSON manifests parse cleanly and all referenced relative paths exist.
  for (const rel of JSON_MANIFESTS) {
    const fullPath = path.join(rootDir, rel);
    let parsed;
    try {
      const text = readNormalized(fullPath);
      parsed = JSON.parse(text);
    } catch (err) {
      errors.push(`Invalid or missing JSON manifest ${rel}: ${err.message}`);
      continue;
    }

    // skills/plugin.json declares "skills": "." relative to skills/.
    const baseDir = rel === 'skills/plugin.json' ? path.dirname(fullPath) : rootDir;
    collectObjectPaths(parsed, rel, baseDir, rootDir, errors);

    if (parsed && Array.isArray(parsed.plugins)) {
      parsed.plugins.forEach((pluginEntry, idx) => {
        collectObjectPaths(pluginEntry, rel, baseDir, rootDir, errors, `plugins[${idx}]`);
      });
    }

    if (rel === '.claude-plugin/marketplace.json') {
      if (typeof parsed.description !== 'string' || !parsed.description.trim()) {
        errors.push(`${rel}: missing non-empty string "description"`);
      }
    }

    if (rel === '.codex-plugin/plugin.json') {
      const iface = parsed && parsed.interface;
      for (const iconKey of ['logo', 'composerIcon']) {
        const iconRef = iface && iface[iconKey];
        if (typeof iconRef !== 'string' || !iconRef.trim()) {
          errors.push(`${rel}: missing non-empty string "interface.${iconKey}"`);
        } else {
          checkReferencedPath(rel, `interface.${iconKey}`, iconRef, baseDir, rootDir, errors);
        }
      }
    }

    if (rel === '.antigravity-plugin/plugin.json') {
      if (typeof parsed.logo !== 'string' || !parsed.logo.trim()) {
        errors.push(`${rel}: missing non-empty string "logo"`);
      } else {
        checkReferencedPath(rel, 'logo', parsed.logo, baseDir, rootDir, errors);
      }
    }

    if (rel === '.claude-plugin/plugin.json' && Object.prototype.hasOwnProperty.call(parsed, 'icon')) {
      checkReferencedPath(rel, 'icon', parsed.icon, baseDir, rootDir, errors);
    }

    if (NON_GEMINI_PLUGIN_MANIFESTS.has(rel)) {
      checkNonGeminiCommands(parsed, rel, errors);
      if (parsed && Array.isArray(parsed.plugins)) {
        parsed.plugins.forEach((pluginEntry, idx) => {
          checkNonGeminiCommands(pluginEntry, rel, errors, `plugins[${idx}]`);
        });
      }
    }

    if (rel === 'package.json') {
      const filesList = Array.isArray(parsed && parsed.files)
        ? new Set(parsed.files.map((entry) => (typeof entry === 'string' ? entry.trim() : '')))
        : new Set();
      for (const reqFile of REQUIRED_PACKAGE_FILES) {
        if (!filesList.has(reqFile)) {
          errors.push(`package.json: "files" must include "${reqFile}"`);
        }
      }
    }
  }

  for (const iconRel of ['.claude-plugin/icon.png', 'assets/icon.png']) {
    if (!fs.existsSync(path.join(rootDir, iconRel))) {
      errors.push(`Missing required icon asset: ${iconRel}`);
    }
  }

  // 2. Gemini auto-discovery collision guard: hooks/hooks.json must not exist.
  const collisionPath = path.join(rootDir, 'hooks', 'hooks.json');
  if (fs.existsSync(collisionPath)) {
    errors.push(
      'hooks/hooks.json must NOT exist (collides with Gemini CLI auto-discovery). Use host-specific hook files.',
    );
  }

  // 3. Hermes manifest must match root plugin.yaml verbatim (normalized LF),
  //    and root plugin.yaml must declare pre_tool_call and pre_verify under provides_hooks.
  try {
    const rootYaml = readNormalized(path.join(rootDir, 'plugin.yaml'));
    if (!hasProvidesHook(rootYaml, 'pre_tool_call')) {
      errors.push('plugin.yaml: provides_hooks must include "pre_tool_call".');
    }
    if (!hasProvidesHook(rootYaml, 'pre_verify')) {
      errors.push('plugin.yaml: provides_hooks must include "pre_verify".');
    }
    const hermesYaml = readNormalized(path.join(rootDir, '.hermes-plugin', 'plugin.yaml'));
    if (rootYaml !== hermesYaml) {
      errors.push('.hermes-plugin/plugin.yaml does not match plugin.yaml verbatim (LF).');
    }
  } catch (err) {
    errors.push(`Missing or unreadable plugin.yaml / .hermes-plugin/plugin.yaml: ${err.message}`);
  }

  // 3b. Gemini CLI hook timeouts must be in milliseconds (>= 1000).
  try {
    const geminiHooksObj = JSON.parse(readNormalized(path.join(rootDir, 'hooks', 'gemini-hooks.json')));
    if (geminiHooksObj && geminiHooksObj.hooks && typeof geminiHooksObj.hooks === 'object') {
      for (const [eventName, groups] of Object.entries(geminiHooksObj.hooks)) {
        if (!Array.isArray(groups)) continue;
        for (const group of groups) {
          const items = group && Array.isArray(group.hooks) ? group.hooks : [group];
          for (const item of items) {
            if (item && Object.prototype.hasOwnProperty.call(item, 'timeout')) {
              if (typeof item.timeout !== 'number' || item.timeout < 1000) {
                errors.push(
                  `hooks/gemini-hooks.json: ${eventName} timeout must be >= 1000 ms, got ${JSON.stringify(item.timeout)}`,
                );
              }
            }
          }
        }
      }
    }
  } catch (err) {
    errors.push(`Failed to validate hooks/gemini-hooks.json timeouts: ${err.message}`);
  }

  // 4. All 6 commands/*.toml must have description =, prompt =, and {{args}}.
  for (const name of COMMAND_NAMES) {
    const rel = `commands/${name}.toml`;
    const fullPath = path.join(rootDir, rel);
    let text;
    try {
      text = readNormalized(fullPath);
    } catch (err) {
      errors.push(`Missing command TOML ${rel}: ${err.message}`);
      continue;
    }
    if (!/^description\s*=/m.test(text)) {
      errors.push(`${rel}: missing "description ="`);
    }
    if (!/^prompt\s*=/m.test(text)) {
      errors.push(`${rel}: missing "prompt ="`);
    }
    if (!text.includes('{{args}}')) {
      errors.push(`${rel}: missing "{{args}}" placeholder`);
    }
  }

  // 5. All 6 .opencode/command/*.md must have YAML frontmatter description: and $ARGUMENTS.
  for (const name of COMMAND_NAMES) {
    const rel = `.opencode/command/${name}.md`;
    const fullPath = path.join(rootDir, rel);
    let text;
    try {
      text = readNormalized(fullPath);
    } catch (err) {
      errors.push(`Missing OpenCode command ${rel}: ${err.message}`);
      continue;
    }
    const fmMatch = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
    if (!fmMatch) {
      errors.push(`${rel}: missing YAML frontmatter`);
    } else if (!/^description:\s*\S+/m.test(fmMatch[1])) {
      errors.push(`${rel}: missing "description:" in YAML frontmatter`);
    }
    if (!text.includes('$ARGUMENTS')) {
      errors.push(`${rel}: missing "$ARGUMENTS" placeholder`);
    }
  }

  // 6. All 6 .openclaw/skills/<name>/SKILL.md must match build-openclaw-skills.render(name).
  for (const name of openclaw.NAMES) {
    const rel = `.openclaw/skills/${name}/SKILL.md`;
    const fullPath = path.join(rootDir, rel);
    let actual;
    try {
      actual = readNormalized(fullPath);
    } catch (err) {
      errors.push(`Missing OpenClaw skill ${rel}: ${err.message}`);
      continue;
    }
    let expected;
    try {
      expected = openclaw.render(name).replace(/\r\n/g, '\n');
    } catch (err) {
      errors.push(`Cannot render OpenClaw skill ${name}: ${err.message}`);
      continue;
    }
    if (actual !== expected) {
      errors.push(`${rel}: out of sync with skills/${name}/SKILL.md (run npm run sync)`);
    }
  }

  // 7. Required companion doc after-install.md.
  if (!fs.existsSync(path.join(rootDir, 'after-install.md'))) {
    errors.push('Missing required file: after-install.md');
  }

  // 8. Host hook portability & placeholder guards.
  const hooksDir = path.join(rootDir, 'hooks');

  for (const hookManifest of ['hooks/cursor-hooks.json', 'hooks/gemini-hooks.json', 'hooks.json']) {
    try {
      const hookText = readNormalized(path.join(rootDir, hookManifest));
      if (hookManifest === 'hooks/cursor-hooks.json' && hookText.includes('OPEN_RATTLE_DIR')) {
        errors.push('hooks/cursor-hooks.json must not contain literal OPEN_RATTLE_DIR placeholder.');
      }
      const hookObj = JSON.parse(hookText);
      const seenScripts = new Set();
      const scanCommands = (node) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          node.forEach(scanCommands);
          return;
        }
        if (typeof node.command === 'string') {
          const re = /\.\/hooks\/([A-Za-z0-9._-]+)/g;
          let match;
          while ((match = re.exec(node.command)) !== null) {
            const scriptName = match[1];
            if (seenScripts.has(scriptName)) continue;
            seenScripts.add(scriptName);
            const resolved = path.resolve(hooksDir, scriptName);
            if (!isInsideRoot(resolved, hooksDir) || !fs.existsSync(resolved)) {
              errors.push(`${hookManifest} references missing hook script: ./hooks/${scriptName}`);
            }
          }
        }
        for (const value of Object.values(node)) {
          scanCommands(value);
        }
      };
      scanCommands(hookObj);
    } catch (err) {
      errors.push(`Failed to validate ${hookManifest}: ${err.message}`);
    }
  }

  try {
    const ccText = readNormalized(path.join(rootDir, 'hooks', 'claude-codex-hooks.json'));
    if (ccText.includes('commandWindows')) {
      errors.push('hooks/claude-codex-hooks.json must not contain commandWindows.');
    }
    if (ccText.includes('${CLAUDE_PLUGIN_ROOT}') || ccText.includes('${PLUGIN_ROOT}')) {
      errors.push(
        'hooks/claude-codex-hooks.json must not contain ${CLAUDE_PLUGIN_ROOT} or ${PLUGIN_ROOT} placeholders.',
      );
    }
  } catch (err) {
    errors.push(`Failed to validate hooks/claude-codex-hooks.json: ${err.message}`);
  }

  try {
    const qoderText = readNormalized(path.join(rootDir, 'hooks', 'qoder-hooks.json'));
    if (qoderText.includes('${QODER_PLUGIN_ROOT}')) {
      errors.push('hooks/qoder-hooks.json must not contain ${QODER_PLUGIN_ROOT} placeholder.');
    }
  } catch (err) {
    errors.push(`Failed to validate hooks/qoder-hooks.json: ${err.message}`);
  }

  try {
    const copilotText = readNormalized(path.join(rootDir, 'hooks', 'copilot-hooks.json'));
    if (copilotText.includes('$PLUGIN_ROOT/') || copilotText.includes('${PLUGIN_ROOT}')) {
      errors.push(
        'hooks/copilot-hooks.json must not contain raw $PLUGIN_ROOT/ or ${PLUGIN_ROOT} shell interpolation.',
      );
    }
  } catch (err) {
    errors.push(`Failed to validate hooks/copilot-hooks.json: ${err.message}`);
  }

  // 9. Semantic regression guard for OpenCode plugin setup() scope.
  const openCodeRel = '.opencode/plugins/open-rattle.mjs';
  try {
    const openCodeText = readNormalized(path.join(rootDir, openCodeRel));
    const exportIdx = openCodeText.indexOf('export default');
    const moduleScope = exportIdx === -1 ? '' : openCodeText.slice(0, exportIdx);
    const hasModuleBaseDir = /(?:^|[;\n])\s*(?:const|let|var)\s+baseDir\b/.test(moduleScope);
    const setupBody = extractMethodBody(openCodeText, /\basync\s+setup\s*\([^)]*\)\s*\{/);
    if (setupBody !== null) {
      const strippedSetup = setupBody
        .replace(/\/\/[^\n]*/g, '')
        .replace(/\/\*[\s\S]*?\*\//g, '');
      const usageRe = /(?<![.\w$])baseDir\b/g;
      const declMatch = /\b(?:const|let|var)\s+baseDir\b/.exec(strippedSetup);
      let firstUsageIdx = -1;
      let usageMatch;
      while ((usageMatch = usageRe.exec(strippedSetup)) !== null) {
        if (declMatch && usageMatch.index >= declMatch.index && usageMatch.index <= declMatch.index + declMatch[0].length) {
          continue;
        }
        firstUsageIdx = usageMatch.index;
        break;
      }
      if (firstUsageIdx !== -1 && !hasModuleBaseDir && (!declMatch || firstUsageIdx < declMatch.index)) {
        errors.push(
          `${openCodeRel}: setup() references "baseDir" without declaring it in setup or plugin scope.`,
        );
      }
    }
  } catch (err) {
    errors.push(`Failed to validate ${openCodeRel}: ${err.message}`);
  }

  return errors;
}

function main() {
  const errors = checkManifests();
  if (errors.length > 0) {
    for (const err of errors) {
      console.error(`ERROR: ${err}`);
    }
    process.exit(1);
  }
  console.log(
    `All ${JSON_MANIFESTS.length} JSON manifests, Hermes plugin.yaml, ${COMMAND_NAMES.length} TOML commands, ${COMMAND_NAMES.length} OpenCode commands, and ${openclaw.NAMES.length} OpenClaw skills validated; hooks/hooks.json absent.`,
  );
}

if (require.main === module) {
  main();
}

module.exports = { COMMAND_NAMES, JSON_MANIFESTS, checkManifests };
