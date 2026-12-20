# Installing open-rattle

`open-rattle` (`0.2.0` — current `main` source, not yet tagged or published to npm as `v0.2.0`) ships zero-binary rules, skills, and slash commands for 25+ coding agents, plus zero-dependency Node.js lifecycle hooks and a standalone CLI (`detect`, `install`, `audit`, `check`, `selftest`).

> Not affiliated with, sponsored by, or endorsed by Anthropic. Apache-2.0 licensed. See [README.md](./README.md) · [한국어](./i18n/README.ko.md) · [Agent Portability Matrix](./docs/agent-portability.md) · [Examples](./examples/README.md) · [Threat Model](./docs/threat-model.md).

## Contents

- [Day-1 Quickstart (Detect & Install)](#day-1-quickstart-detect--install)
- [Plugin & Hook Hosts](#plugin--hook-hosts)
  - [Claude Code & CodeBuddy](#claude-code--codebuddy)
  - [Claude Code Statusline Badge](#claude-code-statusline-badge)
  - [OpenAI Codex (CLI & Desktop)](#openai-codex-cli--desktop)
  - [OpenCode (V2 & V1) & Kilo Code](#opencode-v2--v1--kilo-code)
  - [Oh-My-OpenCode (OmO)](#oh-my-opencode-omo)
  - [Hermes Agent](#hermes-agent)
  - [GitHub Copilot CLI](#github-copilot-cli)
  - [Cursor (Marketplace, hooks & rule-only)](#cursor-marketplace-hooks--rule-only)
  - [Antigravity CLI (`agy`) & Antigravity IDE](#antigravity-cli-agy--antigravity-ide)
  - [Muse Code](#muse-code)
  - [Pi agent harness](#pi-agent-harness)
  - [Oh My Pi (`omp`)](#oh-my-pi-omp)
  - [Kimi Code](#kimi-code)
  - [Gemini CLI & Qwen Code](#gemini-cli--qwen-code)
  - [Qoder (plugin + rule-only)](#qoder-plugin--rule-only)
  - [Devin CLI](#devin-cli)
  - [OpenClaw](#openclaw)
  - [Grok Build](#grok-build)
  - [Goose](#goose)
  - [Skills CLI (Universal)](#skills-cli-universal)
- [Instruction & Rule-File Agents](#instruction--rule-file-agents)
- [CLI Setup & Daily Commands](#cli-setup--daily-commands)
- [Settings & Environment Variables](#settings--environment-variables)
- [Uninstall](#uninstall)

## Day-1 Quickstart (Detect & Install)

Every command below works **today** from GitHub or a local clone — no npm publish required:

```sh
# 1. Verify the 24-scenario anti-cheat & contract harness in <1s
npx --yes --allow-git=all github:jjongguet/open-rattle selftest

# 2. Auto-detect installed coding agents on this machine
npx --yes --allow-git=all github:jjongguet/open-rattle detect

# 3. Install rules/hooks for detected agents (or pass specific targets)
npx --yes --allow-git=all github:jjongguet/open-rattle install
```

Or run directly from a local clone (no `npx` required):

```sh
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
# Preview without modifying files:
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash -s -- --dry-run
# Windows PowerShell:
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

> **npm availability:** Package-registry commands using `@jjongguet/open-rattle` (for example `npx @jjongguet/open-rattle` and `opencode plugin add @jjongguet/open-rattle`) become available **after `v0.2.0` is published to npm**. Until then, use the `github:jjongguet/open-rattle`, marketplace, or local-clone commands shown throughout this guide.

## Plugin & Hook Hosts

### Claude Code & CodeBuddy

**Claude Code (Day-1 marketplace plugin + hooks):**

```text
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle
```

Registers `.claude-plugin/`, `hooks/claude-codex-hooks.json`, `commands/`, `skills/`, and [`AGENTS.md`](./AGENTS.md).

**CodeBuddy:**

CodeBuddy shares the Claude-compatible layout. Copy or link `.claude-plugin/`, `skills/`, `commands/`, and `hooks/claude-codex-hooks.json` into your project or CodeBuddy plugin directory, or drop `AGENTS.md` at the repo root.

### Claude Code Statusline Badge

Display the active mode (`[RATTLE:FULL]`, `[RATTLE:STRICT]`, `[RATTLE:LITE]`) in Claude Code's status bar using the included zero-dependency helper scripts:

- **macOS / Linux:** [`hooks/rattle-statusline.sh`](./hooks/rattle-statusline.sh)
- **Windows (PowerShell):** [`hooks/rattle-statusline.ps1`](./hooks/rattle-statusline.ps1)

Point your Claude Code `statusLine` command in `~/.claude/settings.json` at the script inside your clone or plugin install directory (e.g. `sh /path/to/open-rattle/hooks/rattle-statusline.sh` or `pwsh -NoProfile -File C:\path\to\open-rattle\hooks\rattle-statusline.ps1`). Set `OPEN_RATTLE_HIDE_STATUS=1` or `"hideStatus": true` in `~/.config/open-rattle/config.json` to hide the badge temporarily.

### OpenAI Codex (CLI & Desktop)

**Day-1 marketplace & plugin install:**

```sh
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle
```

Uses `.codex-plugin/`, `.agents/plugins/marketplace.json`, `hooks/claude-codex-hooks.json` (including `Write`/`Edit`/`apply_patch` guarding), `skills/`, and `AGENTS.md`.

**Manual install:**

1. Copy `AGENTS.md` to your repo root (or `~/.codex/AGENTS.md` globally).
2. Copy `skills/` into `.agents/skills/` (or `~/.codex/skills/`).
3. Merge `hooks/claude-codex-hooks.json` into your Codex hooks configuration if lifecycle hooks are enabled.

### OpenCode (V2 & V1) & Kilo Code

**OpenCode (Day-1 local/git install — works before npm publish):**

```sh
git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle
node ~/.local/share/open-rattle/cli/open-rattle.js install opencode            # global shim
node ~/.local/share/open-rattle/cli/open-rattle.js install opencode --project  # project shim
```

This writes a marked ESM re-export shim pointing at `.opencode/plugins/open-rattle.mjs` inside your clone (do not copy `.opencode/plugins/*` directly, which breaks its sibling imports).

Alternatively, reference `.opencode/plugins/open-rattle.mjs` directly in your `opencode.json`:

```json
{
  "plugins": ["~/.local/share/open-rattle/.opencode/plugins/open-rattle.mjs"]
}
```

- **OpenCode V2:** Point your OpenCode V2 config at `.opencode/` (plugin, commands, and skills) or run `node cli/open-rattle.js install opencode --project` from your clone.
- **OpenCode V1:** Run `node cli/open-rattle.js install opencode` (global) or `node cli/open-rattle.js install opencode --project` (project) from your clone, and add `AGENTS.md` + `skills/` to your repo.

The plugin registers `tool.execute.before` (`patch`/`patchText` guard) and a non-blocking advisory `session.idle` contract check alongside context/compaction guidance.

**OpenCode via npm *(after `v0.2.0` npm publish)*:**

```sh
opencode plugin add @jjongguet/open-rattle
```

**Kilo Code:**

Kilo Code supports `AGENTS.md` and OpenCode-compatible rule/skill layouts. Copy `AGENTS.md` to your project root and optionally copy `.opencode/` or `skills/` into your Kilo Code config directory.

### Oh-My-OpenCode (OmO)

`open-rattle` supports both Oh-My-OpenCode architectures:

- **OmO 5.0 (Pi extension):** Clone the repository and register `pi-extension/` in your OmO 5.0 extensions config (or launch via the Pi extension loader pointing at `pi-extension/index.js`). Pair with `AGENTS.md` and `skills/`.
- **OpenCode edition / `oh-my-opencode-slim`:** Clone the repo and run `node cli/open-rattle.js install opencode` (or `--project`) to write the marked ESM re-export shim pointing at `.opencode/plugins/open-rattle.mjs`, alongside `skills/` and `AGENTS.md`.

### Hermes Agent

**Day-1 plugin CLI install:**

```sh
hermes plugins install jjongguet/open-rattle --enable
```

**Manual install:**

Hermes Agent discovers both the root `plugin.yaml` + `__init__.py` entry point and the `.hermes-plugin/` mirror:

```sh
git clone https://github.com/jjongguet/open-rattle ~/.hermes/plugins/open-rattle
```

Enable `open-rattle` in your Hermes config. `skills/` and `AGENTS.md` are shared directly, and the pure Python stdlib `pre_tool_call` guard works without Node.js.

### GitHub Copilot CLI

```sh
copilot plugin install jjongguet/open-rattle
```

Uses `.github/plugin/`, `hooks/copilot-hooks.json`, `commands/`, and `skills/`. For instruction-only fallback, copy `.github/copilot-instructions.md` into the target repo.

### Cursor (Marketplace, hooks & rule-only)

**Cursor Marketplace (native relative hooks):**

The repo ships `.cursor-plugin/plugin.json` for Cursor Marketplace discovery alongside `adapters/rules/cursor/open-rattle.mdc` and `hooks/cursor-hooks.json` (`sessionStart`, `beforeSubmitPrompt`, `preToolUse`, and `stop`). Native Cursor Marketplace hook entries resolve via relative paths (`./hooks/*.js`), so installing the marketplace plugin requires no hardcoded absolute paths.

**Manual lifecycle hooks (Node.js):**

```sh
# User scope (~/.cursor/hooks.json, default)
node scripts/cursor-hooks.js install

# Project scope (.cursor/hooks.json)
node scripts/cursor-hooks.js install --project
```

Merges `hooks/cursor-hooks.json` safely without clobbering unrelated handlers. Remove only `open-rattle` entries with:

```sh
node scripts/cursor-hooks.js uninstall            # user scope
node scripts/cursor-hooks.js uninstall --project  # project scope
```

**Rule-only (zero-binary):**

```sh
mkdir -p .cursor/rules
cp /path/to/open-rattle/adapters/rules/cursor/open-rattle.mdc .cursor/rules/open-rattle.mdc
```

### Antigravity CLI (`agy`) & Antigravity IDE

**Plugin install:**

```sh
agy plugin install jjongguet/open-rattle
```

Uses `.antigravity-plugin/plugin.json`, root `hooks.json` (`SessionStart`, `PreToolUse`, `Stop`), `rules/AGENTS.md`, `adapters/rules/antigravity/open-rattle.md`, and `skills/`.

**Manual / workspace-only:**

1. Copy `adapters/rules/antigravity/open-rattle.md` into your repo's `.agents/rules/open-rattle.md` path (or keep `AGENTS.md` at repo root).
2. Install skills via `npx skills add jjongguet/open-rattle`.

Both Antigravity CLI (`agy`) and Antigravity IDE automatically discover `.agents/rules/` and the installed skills.

### Muse Code

Muse Code reads `.muse-plugin/plugin.json`, `.muse-plugin/marketplace.json`, and root `AGENTS.md`. Install via Muse Code's plugin loader pointing to `jjongguet/open-rattle` (or a local clone), or copy `AGENTS.md` into your project root for zero-binary guidance.

### Pi agent harness

Register `pi-extension/` in your Pi configuration or load it directly from a clone:

```sh
git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle
pi --extension ~/.local/share/open-rattle/pi-extension
```

Combine with `AGENTS.md` and `skills/` for full contract-first instructions and `/open-rattle-check`.

### Oh My Pi (`omp`)

`omp` loads Pi-compatible extensions and skills:

1. Clone `https://github.com/jjongguet/open-rattle` (e.g. `~/.local/share/open-rattle`).
2. Add `pi-extension/` to your `omp` extensions config.
3. Place `AGENTS.md` at repo root (or copy `skills/` into your `omp` skills directory).

### Kimi Code

Kimi Code reads `.kimi-plugin/`:

1. Install via Kimi Code's plugin loader pointing to `jjongguet/open-rattle` (or a local clone containing `.kimi-plugin/`).
2. Confirm `skills/`, `commands/`, and `AGENTS.md` are available in the workspace.

### Gemini CLI & Qwen Code

**Gemini CLI:**

```sh
gemini extensions install https://github.com/jjongguet/open-rattle
```

Uses `gemini-extension.json`, `commands/`, `skills/`, and [`AGENTS.md`](./AGENTS.md).

> **Note:** `open-rattle` intentionally does **not** ship `hooks/hooks.json`, because Gemini CLI auto-discovers `hooks/hooks.json` inside extensions/workspaces and would otherwise collide with host-specific hook files.

**Qwen Code:**

Qwen Code reads `gemini-extension.json`, `AGENTS.md`, and `skills/`. Install from a clone or copy `AGENTS.md` and `skills/` into your project (or `~/.qwen/`).

### Qoder (plugin + rule-only)

**Plugin install (hooks + commands + skills):**

Load `.qoder-plugin/` (references `hooks/qoder-hooks.json`, `commands/`, and `skills/`) via Qoder's plugin installer or from a local clone of `jjongguet/open-rattle`.

**Rule-only install (zero-binary):**

Copy `adapters/rules/qoder/open-rattle.md` into your target repository's `.qoder/rules/open-rattle.md` path.

### Devin CLI

Install from `.devin-plugin/`:

```sh
git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle
```

Register `.devin-plugin/` in Devin CLI, or copy `AGENTS.md` and `skills/` for guidance-only use.

### OpenClaw

OpenClaw loads skills from `.openclaw/skills/`:

```sh
mkdir -p .openclaw/skills
cp -r /path/to/open-rattle/.openclaw/skills/* .openclaw/skills/
```

Include `AGENTS.md` at the repo root so every turn starts with contract-first rules.

### Grok Build

Point Grok Build's plugin installer at `jjongguet/open-rattle` or a local clone containing `.grok-plugin/`, and keep `AGENTS.md` at the repo root.

### Goose

Point Goose's extension/plugin config at a clone of `jjongguet/open-rattle` (root `plugin.json` and `skills/`), or copy `AGENTS.md` into the project root (or `~/.config/goose/`).

### Skills CLI (Universal)

Install the portable `open-rattle` skill pack into any Skills-CLI-compatible harness:

```sh
npx skills add jjongguet/open-rattle
```

## Instruction & Rule-File Agents

For editors and CLI agents without native plugin/hook manifests, copy the matching rule file (or root `AGENTS.md`). Zero runtime binary is required.

| Agent | File to copy into your repo (or global rules dir) | Notes |
| --- | --- | --- |
| **Windsurf** | `adapters/rules/windsurf/open-rattle.md` → `.windsurf/rules/open-rattle.md` | Cascade rule file |
| **Cline (extension & CLI)** | `adapters/rules/cline/open-rattle.md` → `.clinerules/open-rattle.md` | Shared by VS Code extension and Cline CLI |
| **GitHub Copilot Chat** | `.github/copilot-instructions.md` | Repo-wide Copilot Chat instructions |
| **Kiro** | `adapters/rules/kiro/open-rattle.md` → `.kiro/steering/open-rattle.md` | Kiro steering rule |
| **Zed** | `AGENTS.md` | Root agent instructions |
| **CodeWhale** | `AGENTS.md` | Root agent instructions (pair with `skills/` if enabled) |
| **VS Code + Codex extension** | `AGENTS.md` (and `.agents/skills/` / `skills/`) | Shares Codex instruction rules |
| **JetBrains Junie** | `AGENTS.md` | Place at repo root or map into Junie guidelines |
| **Amp** | `AGENTS.md` | Root agent instructions |
| **Jules** | `AGENTS.md` | Root agent instructions |
| **Factory Droid** | `AGENTS.md` | Root agent instructions |
| **Command Code** | `AGENTS.md` | Root agent instructions |
| **Freebuff CLI** | `AGENTS.md` | Root agent instructions |
| **DeepSeek Harness (`dsh`)** | `AGENTS.md` | Root agent instructions (pair with `skills/` if supported) |

## CLI Setup & Daily Commands

Run via `open-rattle <cmd>` (after installing with `install.sh` / `install.ps1`) or `node cli/open-rattle.js <cmd>` from a clone:

```sh
npx --yes --allow-git=all github:jjongguet/open-rattle init               # Create starter rattle.toml
npx --yes --allow-git=all github:jjongguet/open-rattle contract init      # Create starter .rattle/contract.json
npx --yes --allow-git=all github:jjongguet/open-rattle check [--json]     # Execute declared ensures checks now
npx --yes --allow-git=all github:jjongguet/open-rattle audit [--json]     # Deterministic git-diff anti-cheat scan (any editor/CI)
npx --yes --allow-git=all github:jjongguet/open-rattle detect [--json]    # Detect installed coding agents
npx --yes --allow-git=all github:jjongguet/open-rattle install [agent|auto] # Install rules/hooks for detected or named agent
npx --yes --allow-git=all github:jjongguet/open-rattle uninstall          # Remove open-rattle entries safely
npx --yes --allow-git=all github:jjongguet/open-rattle mode               # Show active mode
npx --yes --allow-git=all github:jjongguet/open-rattle mode strict        # Set mode (lite | full | strict | off)
npx --yes --allow-git=all github:jjongguet/open-rattle selftest           # Run 24 deterministic anti-cheat scenarios
npx --yes --allow-git=all github:jjongguet/open-rattle cursor install     # Wire Cursor lifecycle hooks (--project for repo scope)
npx --yes --allow-git=all github:jjongguet/open-rattle cursor uninstall   # Remove Cursor lifecycle hooks
npx --yes --allow-git=all github:jjongguet/open-rattle doctor [--json]    # Inspect installed hooks and config
```

## Settings & Environment Variables

### Persistent Config (`~/.config/open-rattle/config.json`)

Set a default mode across sessions with `/open-rattle default <mode>` or edit `~/.config/open-rattle/config.json`:

```json
{
  "defaultMode": "full",
  "quietStartup": false,
  "hideStatus": false
}
```

Valid `defaultMode` values: `"lite"`, `"full"`, `"strict"`, `"off"`.

### Environment Variables

| Variable | Description |
| --- | --- |
| `OPEN_RATTLE_DEFAULT_MODE` | Default mode (`lite`, `full`, `strict`, `off`) when no session or config override applies. |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Pattern controlling which subagents receive hook context injection. |
| `OPEN_RATTLE_GUARD` | Set to `0` to disable the `PreToolUse` anti-cheating guard (enabled by default). |
| `OPEN_RATTLE_ENSURES` | Set to `0` to disable deterministic `Stop` hook `ensures` verification (enabled by default). |
| `OPEN_RATTLE_BYPASS` | Set to `1` for an explicit one-shot emergency bypass of guard and `ensures` hooks. |
| `OPEN_RATTLE_STATE_DIR` | Overrides the directory storing session mode and circuit-breaker state. |
| `OPEN_RATTLE_QUIET_STARTUP` | Truthy value (`1`/`true`/`yes`/`on`) suppresses startup notices from hook injection. |
| `OPEN_RATTLE_HIDE_STATUS` | Truthy value (`1`/`true`/`yes`/`on`) hides statusline badge output. |

Precedence: session override (`/open-rattle <mode>`) → `OPEN_RATTLE_DEFAULT_MODE` → `~/.config/open-rattle/config.json` → `full`.

## Uninstall

Remove locally registered `open-rattle` hooks and entries via the CLI or cleanup script without clobbering unrelated config:

```sh
npx --yes --allow-git=all github:jjongguet/open-rattle uninstall
# or from a local clone:
node scripts/uninstall.js
```

Per-host removal:

| Host | Uninstall Command / Files to Remove |
| --- | --- |
| **Claude Code** | `/plugin uninstall open-rattle@open-rattle` (and optionally remove marketplace `jjongguet/open-rattle` and statusline hook) |
| **CodeBuddy** | Remove copied `.claude-plugin/`, `skills/`, `commands/`, and `open-rattle` entries from hooks config |
| **OpenAI Codex (CLI & Desktop)** | Remove `open-rattle` plugin (or delete copied `AGENTS.md`, skills, and hook entries) |
| **OpenCode (V2 & V1) / Kilo Code** | Remove `open-rattle` from `opencode.json` and any copied `.opencode/`, `skills/`, `AGENTS.md` |
| **Oh-My-OpenCode (OmO)** | Remove `pi-extension/` (OmO 5.0) or `.opencode/plugins/` (OpenCode edition / `oh-my-opencode-slim`) |
| **Hermes Agent** | Disable and remove `~/.hermes/plugins/open-rattle` (or uninstall via `hermes plugins`) |
| **GitHub Copilot CLI** | `copilot plugin uninstall jjongguet/open-rattle` |
| **Cursor** | `node scripts/cursor-hooks.js uninstall` (`--project` for repo scope), uninstall `.cursor-plugin/` entry, and delete `.cursor/rules/open-rattle.mdc` |
| **Antigravity CLI / IDE** | Uninstall `open-rattle` plugin, delete `.agents/rules/open-rattle.md`, and remove installed `open-rattle*` skills |
| **Muse Code** | Uninstall `.muse-plugin/` entry and remove `AGENTS.md` |
| **Pi agent harness** | Remove `--extension .../pi-extension` from your Pi command/config |
| **Oh My Pi (`omp`)** | Remove `pi-extension/` from your `omp` extensions config and copied skills |
| **Kimi Code** | Uninstall the `.kimi-plugin/` plugin in Kimi Code |
| **Gemini CLI** | `open-rattle gemini uninstall` (`--project` for repo scope) and/or `gemini extensions uninstall open-rattle` |
| **Qwen Code** | Remove extension/copied `skills/` and `AGENTS.md` from `~/.qwen/` or project root |
| **Qoder** | Uninstall the `.qoder-plugin/` plugin and/or delete `.qoder/rules/open-rattle.md` |
| **Devin CLI** | Uninstall the `.devin-plugin/` plugin or remove copied `AGENTS.md` / `skills/` |
| **OpenClaw** | Delete `.openclaw/skills/open-rattle*` |
| **Grok Build** | Uninstall the `.grok-plugin/` plugin |
| **Goose** | Remove the `open-rattle` plugin entry (`plugin.json`) and/or `AGENTS.md` hint |
| **Skills CLI** | Remove installed `open-rattle*` directories from your skills location |
| **Windsurf** | Delete `.windsurf/rules/open-rattle.md` |
| **Cline (extension & CLI)** | Delete `.clinerules/open-rattle.md` |
| **GitHub Copilot Chat** | Delete `.github/copilot-instructions.md` (or remove the `open-rattle` section) |
| **Kiro** | Delete `.kiro/steering/open-rattle.md` |
| **Zed / CodeWhale / VS Code + Codex / Junie / Amp / Jules / Factory Droid / Command Code / Freebuff CLI / DeepSeek Harness (`dsh`)** | Remove `AGENTS.md` (or delete the `open-rattle` section if shared) |

To also remove persisted defaults and state:

```sh
rm -rf ~/.config/open-rattle
```
