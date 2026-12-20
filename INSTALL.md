# Installing open-rattle

`open-rattle` (`0.3.0`) ships portable rules, skills, and slash commands alongside lifecycle-hook adapters (7 live-verified Tier 1 hosts, 3 wired Tier 2 hosts) and a zero-npm-dependency CLI (`init`, `contract init`, `baseline`, `check`, `audit`, `detect`, `install`, `selftest`, `doctor`).

> Inspired by [Anthropic's Rattle](https://github.com/anthropics/rattle). Unlike `anthropics/rattle` (a dependently-typed proof assistant & compiler research preview), `open-rattle` is a lightweight hook/CLI plugin for everyday coding agents — **not** a formal proof checker and **not** a sandbox. Independent Apache-2.0 project; not affiliated with, sponsored by, or endorsed by Anthropic.
>
> See [README.md](./README.md) · [한국어](./i18n/README.ko.md) · [Agent Portability Matrix](./docs/agent-portability.md) · [Examples](./examples/README.md) · [Threat Model](./docs/threat-model.md).

## Contents

- [Day-1 Quickstart (Detect & Install)](#day-1-quickstart-detect--install)
- [Tier 1 — Live-Verified Hook Hosts (7)](#tier-1--live-verified-hook-hosts-7)
  - [Claude Code & CodeBuddy](#claude-code--codebuddy)
  - [Claude Code Statusline Badge](#claude-code-statusline-badge)
  - [OpenAI Codex (CLI & Desktop)](#openai-codex-cli--desktop)
  - [Antigravity CLI (`agy`) & Antigravity IDE](#antigravity-cli-agy--antigravity-ide)
  - [OpenCode (V2 & V1) & Kilo Code](#opencode-v2--v1--kilo-code)
  - [Oh-My-OpenCode (OmO 5.1) & Pi / `omp`](#oh-my-opencode-omo-51--pi--omp)
  - [Hermes Agent](#hermes-agent)
  - [GitHub Copilot CLI](#github-copilot-cli)
- [Tier 2 — Wired Hook Adapters (Auth-Gated / Unverified Live)](#tier-2--wired-hook-adapters-auth-gated--unverified-live)
  - [Cursor (Marketplace, hooks & rule-only)](#cursor-marketplace-hooks--rule-only)
  - [Gemini CLI & Qwen Code](#gemini-cli--qwen-code)
  - [Qoder (plugin + rule-only)](#qoder-plugin--rule-only)
- [Tier 3 — Portable Rules, Skills & Metadata Only](#tier-3--portable-rules-skills--metadata-only)
  - [Muse Code](#muse-code)
  - [Kimi Code](#kimi-code)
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

Install the CLI and wire detected direct hosts (Cursor, Gemini CLI, OpenCode) in one line:

```sh
# macOS / Linux / WSL
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
# Preview without modifying files:
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash -s -- --dry-run
# Windows PowerShell:
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

Then run:

```sh
# 1. Verify the 40-scenario anti-cheat & contract harness in <1s
open-rattle selftest

# 2. Auto-detect installed coding agents on this machine
open-rattle detect

# 3. Configure detected direct hosts or inspect plugin commands
open-rattle install --all
```

> **Package availability:** `open-rattle` is **not yet published on npm**. Use the `curl ... | bash` / `irm ... | iex` installer, marketplace commands, or `git clone` commands below.

## Tier 1 — Live-Verified Hook Hosts (7)

### Claude Code & CodeBuddy

**Claude Code (marketplace plugin + `PreToolUse` / `Stop` hooks):**

```text
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle
```

Registers `.claude-plugin/`, `hooks/claude-codex-hooks.json`, `commands/`, `skills/`, and [`AGENTS.md`](./AGENTS.md).

**CodeBuddy (Tier 3 metadata mirror):**

CodeBuddy shares the Claude-compatible layout. Copy or link `.claude-plugin/`, `skills/`, and `commands/` into your project or CodeBuddy plugin directory, or drop `AGENTS.md` at the repo root. Hook execution is not live-verified on CodeBuddy.

### Claude Code Statusline Badge

Display the active mode (`[RATTLE:FULL]`, `[RATTLE:STRICT]`, `[RATTLE:LITE]`) in Claude Code's status bar using the included zero-dependency helper scripts:

- **macOS / Linux:** [`hooks/rattle-statusline.sh`](./hooks/rattle-statusline.sh)
- **Windows (PowerShell):** [`hooks/rattle-statusline.ps1`](./hooks/rattle-statusline.ps1)

Point your Claude Code `statusLine` command in `~/.claude/settings.json` at the script inside your clone or plugin install directory (e.g. `sh /path/to/open-rattle/hooks/rattle-statusline.sh` or `pwsh -NoProfile -File C:\path\to\open-rattle\hooks\rattle-statusline.ps1`). Set `OPEN_RATTLE_HIDE_STATUS=1` or `"hideStatus": true` in `~/.config/open-rattle/config.json` to hide the badge temporarily.

### OpenAI Codex (CLI & Desktop)

**Marketplace & plugin install (`PreToolUse` / `Stop` hooks):**

```sh
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle
```

Uses `.codex-plugin/`, `.agents/plugins/marketplace.json`, `hooks/claude-codex-hooks.json` (including `Write`/`Edit`/`apply_patch` guarding), `skills/`, and `AGENTS.md`.

**Manual install:**

1. Copy `AGENTS.md` to your repo root (or `~/.codex/AGENTS.md` globally).
2. Copy `skills/` into `.agents/skills/` (or `~/.codex/skills/`).
3. Merge `hooks/claude-codex-hooks.json` into your Codex hooks configuration if lifecycle hooks are enabled.

### Antigravity CLI (`agy`) & Antigravity IDE

**Plugin install (`SessionStart`, `PreToolUse`, `Stop` hooks):**

```sh
git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle && agy plugin install ~/.local/share/open-rattle
# Or, if you already installed with install.sh:
agy plugin install ~/.local/share/open-rattle
```

Uses `.antigravity-plugin/plugin.json`, root `hooks.json` (`SessionStart`, `PreToolUse`, `Stop`), `rules/AGENTS.md`, `adapters/rules/antigravity/open-rattle.md`, and `skills/`.

**Manual / workspace-only:**

1. Copy `adapters/rules/antigravity/open-rattle.md` into your repo's `.agents/rules/open-rattle.md` path (or keep `AGENTS.md` at repo root).
2. Install skills via `npx skills add jjongguet/open-rattle`.

Both Antigravity CLI (`agy`) and Antigravity IDE automatically discover `.agents/rules/` and the installed skills.

### OpenCode (V2 & V1) & Kilo Code

**OpenCode (local/git install — `tool.execute.before` guard + advisory `session.idle`):**

```sh
git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle
node ~/.local/share/open-rattle/cli/open-rattle.js install opencode            # global shim
node ~/.local/share/open-rattle/cli/open-rattle.js install opencode --project  # project shim
```

This writes a marked ESM re-export shim (`.opencode/plugins/open-rattle.js`, auto-discovered by OpenCode 1.19+) pointing at `.opencode/plugins/open-rattle.mjs` inside your clone (do not copy `.opencode/plugins/*` directly, which breaks its sibling imports).

Alternatively, reference `.opencode/plugins/open-rattle.mjs` directly in your `opencode.json`:

```json
{
  "plugin": ["file:///path/to/.local/share/open-rattle/.opencode/plugins/open-rattle.mjs"]
}
```

- **OpenCode V2:** Point your OpenCode V2 config at `.opencode/` (plugin, commands, and skills) or run `node cli/open-rattle.js install opencode --project` from your clone.
- **OpenCode V1:** Run `node cli/open-rattle.js install opencode` (global) or `node cli/open-rattle.js install opencode --project` (project) from your clone, and add `AGENTS.md` + `skills/` to your repo.

The plugin registers `tool.execute.before` (`edit` `oldString`/`newString`, `patch`/`patchText` guard) and a **non-blocking advisory** `session.idle` contract check alongside context/compaction guidance.

**Kilo Code (Tier 3 rules/skills):**

Kilo Code supports `AGENTS.md` and OpenCode-compatible rule/skill layouts. Copy `AGENTS.md` to your project root and optionally copy `.opencode/` or `skills/` into your Kilo Code config directory.

### Oh-My-OpenCode (OmO 5.1) & Pi / `omp`

`open-rattle` provides `tool_call` guarding plus the manual `/open-rattle-check` command (no automatic Stop hook):

- **OmO 5.1 / Pi agent harness:** Clone the repository and register `pi-extension/` (or pass `--extension`):

```sh
git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle
pi --extension ~/.local/share/open-rattle/pi-extension
```

- **Oh My Pi (`omp`):** Add `pi-extension/` to your `omp` extensions config and pair with `AGENTS.md` and `skills/`.
- **OpenCode edition / `oh-my-opencode-slim`:** Run `node cli/open-rattle.js install opencode` (or `--project`) from your clone to write the marked ESM re-export shim pointing at `.opencode/plugins/open-rattle.mjs`.

### Hermes Agent

**Plugin CLI install (`pre_tool_call` guard + `pre_verify` stop gate):**

```sh
hermes plugins install jjongguet/open-rattle --enable
```

**Manual install:**

Hermes Agent discovers both the root `plugin.yaml` + `__init__.py` entry point and the `.hermes-plugin/` mirror:

```sh
git clone https://github.com/jjongguet/open-rattle ~/.hermes/plugins/open-rattle
```

Enable `open-rattle` in your Hermes config. `skills/` and `AGENTS.md` are shared directly, and both the pure Python stdlib `pre_tool_call` guard and the native `pre_verify` stop/verification gate run without Node.js.

### GitHub Copilot CLI

```sh
copilot plugin install jjongguet/open-rattle
```

Uses `.github/plugin/`, `hooks/copilot-hooks.json`, `commands/`, and `skills/`. Copilot CLI enforces `preToolUse` only (no Stop hook). For instruction-only fallback, copy `.github/copilot-instructions.md` into the target repo.

## Tier 2 — Wired Hook Adapters (Auth-Gated / Unverified Live)

### Cursor (Marketplace, hooks & rule-only)

Hook adapter is wired (`preToolUse` and `stop` via `hooks/cursor-hooks.json`), but auth-gated in local automated sandbox runs.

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

### Gemini CLI & Qwen Code

**Gemini CLI (hook adapter wired; auth-gated in local sandbox runs):**

```sh
gemini extensions install https://github.com/jjongguet/open-rattle
# Wire BeforeTool / AfterAgent lifecycle hooks:
open-rattle install gemini
```

Uses `gemini-extension.json`, `hooks/gemini-hooks.json` (millisecond timeouts: `8000–25000`, includes `BeforeAgent` and `SubagentStart`), `scripts/gemini-hooks.js`, `commands/`, `skills/`, and [`AGENTS.md`](./AGENTS.md).

> **Note:** `open-rattle` intentionally does **not** ship `hooks/hooks.json`, because Gemini CLI auto-discovers `hooks/hooks.json` inside extensions/workspaces and would otherwise collide with host-specific hook files.

**Qwen Code (Tier 3 rules/skills):**

Qwen Code reads `gemini-extension.json`, `AGENTS.md`, and `skills/`. Install from a clone or copy `AGENTS.md` and `skills/` into your project (or `~/.qwen/`).

### Qoder (plugin + rule-only)

Hook adapter is wired (`hooks/qoder-hooks.json`: `UserPromptSubmit` + subagent injection), but not live-verified.

**Plugin install:**

Load `.qoder-plugin/` (references `hooks/qoder-hooks.json`, `commands/`, and `skills/`) via Qoder's plugin installer or from a local clone of `jjongguet/open-rattle`.

**Rule-only install (zero-binary):**

Copy `adapters/rules/qoder/open-rattle.md` into your target repository's `.qoder/rules/open-rattle.md` path.

## Tier 3 — Portable Rules, Skills & Metadata Only

These hosts have no runtime `open-rattle` hooks. Pair rule/skill installation with `open-rattle audit` and `open-rattle check` locally or in CI.

### Muse Code

Muse Code reads `.muse-plugin/plugin.json`, `.muse-plugin/marketplace.json`, and root `AGENTS.md`. Install via Muse Code's plugin loader pointing to `jjongguet/open-rattle` (or a local clone), or copy `AGENTS.md` into your project root.

### Kimi Code

Kimi Code reads `.kimi-plugin/`:

1. Install via Kimi Code's plugin loader pointing to `jjongguet/open-rattle` (or a local clone containing `.kimi-plugin/`).
2. Confirm `skills/`, `commands/`, and `AGENTS.md` are available in the workspace.

### Devin CLI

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

### Instruction & Rule-File Agents

For editors and CLI agents without plugin/hook manifests, copy the matching rule file (or root `AGENTS.md`). Zero runtime binary is required.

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
open-rattle init [--mode lite|full|strict] [--force]   # Create starter rattle.toml
open-rattle contract init [--issue ID] [--force]       # Create starter .rattle/contract.json
open-rattle baseline [--record | --show | --clear] [--allow-skipped] [--json]  # Manage .rattle/baseline.json
open-rattle check [--json]                             # Run ensures, test-truth, and git-diff checks
open-rattle audit [--staged|--diff <ref>|<paths...>] [--strict] [--json]  # Deterministic diff/file scan
open-rattle detect [--json]                            # Detect installed coding agents
open-rattle install [agent|auto|all] [--all] [--project] [--dry-run] [--force]
open-rattle uninstall                                  # Remove open-rattle entries safely
open-rattle mode [lite|full|strict|off]                # Show or set default mode
open-rattle selftest [--json]                          # Run 40 deterministic anti-cheat & contract scenarios
open-rattle cursor install|uninstall [--project]       # Manage Cursor lifecycle hooks
open-rattle gemini install|uninstall [--project]       # Manage Gemini CLI lifecycle hooks
open-rattle doctor [--json]                            # Inspect installed hooks and config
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
| `OPEN_RATTLE_MODE` | Overrides the active mode for the current hook invocation. |
| `OPEN_RATTLE_DEFAULT_MODE` | Default mode (`lite`, `full`, `strict`, `off`) when no session or config override applies. |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Pattern controlling which subagents receive hook context injection. |
| `OPEN_RATTLE_GUARD` | Set to `0` to disable the `PreToolUse` anti-cheating guard (enabled by default). |
| `OPEN_RATTLE_ENSURES` | Set to `0` to disable deterministic `Stop` hook `ensures` verification (enabled by default). |
| `OPEN_RATTLE_BYPASS` | Set to `1` for an explicit operator bypass of guard and `ensures` hooks. |
| `OPEN_RATTLE_STATE_DIR` | Overrides the directory storing session mode and circuit-breaker state. |
| `OPEN_RATTLE_BIN_DIR` | Overrides the CLI install directory used by the installer. |
| `OPEN_RATTLE_QUIET_STARTUP` | Truthy value (`1`/`true`/`yes`/`on`) suppresses startup notices from hook injection. |
| `OPEN_RATTLE_HIDE_STATUS` | Truthy value (`1`/`true`/`yes`/`on`) hides statusline badge output. |

Precedence: `OPEN_RATTLE_MODE` (hook invocation) → session override (`/open-rattle <mode>`) → `OPEN_RATTLE_DEFAULT_MODE` → `~/.config/open-rattle/config.json` → `full`.

## Uninstall

Remove locally registered `open-rattle` hooks and entries via the CLI or cleanup script without clobbering unrelated config:

```sh
open-rattle uninstall
# or from a local clone:
node scripts/uninstall.js
```

Per-host removal:

| Host | Uninstall Command / Files to Remove |
| --- | --- |
| **Claude Code** | `/plugin uninstall open-rattle@open-rattle` (and optionally remove marketplace `jjongguet/open-rattle` and statusline hook) |
| **CodeBuddy** | Remove copied `.claude-plugin/`, `skills/`, `commands/`, and `open-rattle` entries from hooks config |
| **OpenAI Codex (CLI & Desktop)** | Remove `open-rattle` plugin (or delete copied `AGENTS.md`, skills, and hook entries) |
| **OpenCode (V2 & V1) / Kilo Code** | Remove `open-rattle` shim / `opencode.json` entry and any copied `.opencode/`, `skills/`, `AGENTS.md` |
| **Oh-My-OpenCode (OmO 5.1) / Pi / `omp`** | Remove `pi-extension/` (or `.opencode/plugins/` shim for OpenCode-based OmO editions) |
| **Hermes Agent** | Disable and remove `~/.hermes/plugins/open-rattle` (or uninstall via `hermes plugins`) |
| **GitHub Copilot CLI** | `copilot plugin uninstall jjongguet/open-rattle` |
| **Cursor** | `node scripts/cursor-hooks.js uninstall` (`--project` for repo scope), uninstall `.cursor-plugin/` entry, and delete `.cursor/rules/open-rattle.mdc` |
| **Antigravity CLI / IDE** | Uninstall `open-rattle` plugin, delete `.agents/rules/open-rattle.md`, and remove installed `open-rattle*` skills |
| **Muse Code** | Uninstall `.muse-plugin/` entry and remove `AGENTS.md` |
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
