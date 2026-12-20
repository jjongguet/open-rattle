# Agent Portability Matrix

`open-rattle` (`0.2.0` — current `main` source / next release line) follows a single-source-of-truth (SSOT) adapter design: contract rules, the 5 pillars, modes, and anti-cheating invariants live once in [`AGENTS.md`](../AGENTS.md) and [`skills/`](../skills/open-rattle/SKILL.md), and every host artifact below is a thin manifest, rule copy, or bridge over that shared core.

See [INSTALL.md](../INSTALL.md) for step-by-step setup and uninstall instructions, and [README.md](../README.md) for the overview.

## Adapter Matrix (25+ Agents)

| Host / Ecosystem | Repo Files | Capabilities & Notes |
| --- | --- | --- |
| **Claude Code** | `.claude-plugin/`, `hooks/claude-codex-hooks.json`, `hooks/rattle-statusline.{sh,ps1}`, `commands/`, `skills/`, `CLAUDE.md` | Full plugin: session/subagent injection, `PreToolUse` anti-cheating guard (`warn` in `full`, `block` in `strict`), `Stop` deterministic `ensures` verifier, optional `[RATTLE:*]` statusline badge, all 6 slash commands. |
| **CodeBuddy** | `.claude-plugin/`, `hooks/claude-codex-hooks.json`, `commands/`, `skills/`, `AGENTS.md` | Claude-compatible plugin, hooks, commands, and skills. |
| **OpenAI Codex (CLI & Desktop)** | `.codex-plugin/`, `.agents/plugins/`, `hooks/claude-codex-hooks.json`, `skills/`, `AGENTS.md` | Plugin + marketplace manifest, lifecycle hooks, skills, and root instructions. |
| **OpenCode (V2 & V1)** | `.opencode/`, `commands/`, `skills/`, `AGENTS.md` | V2 & V1 plugin/bridge (`@jjongguet/open-rattle`) with session guidance, guard/`ensures` hooks, commands, and skills. |
| **Oh-My-OpenCode (OmO)** | `pi-extension/`, `.opencode/plugins/`, `skills/`, `AGENTS.md` | OmO 5.0 loads `pi-extension/`; OpenCode edition / `oh-my-opencode-slim` loads `.opencode/plugins/`. |
| **Hermes Agent** | `plugin.yaml`, `__init__.py`, `.hermes-plugin/`, `skills/`, `AGENTS.md` | Root Python plugin entry point plus `.hermes-plugin/` mirror exposing hooks, commands, and skills. |
| **GitHub Copilot CLI** | `.github/plugin/`, `hooks/copilot-hooks.json`, `commands/`, `skills/` | Plugin manifest, Copilot lifecycle hooks, slash commands, and skills. |
| **Cursor (Marketplace, hooks & rule-only)** | `.cursor-plugin/`, `.cursor/rules/open-rattle.mdc`, `hooks/cursor-hooks.json`, `scripts/cursor-hooks.js` | Cursor Marketplace manifest, zero-binary `.mdc` rule, or lifecycle hooks via `scripts/cursor-hooks.js` (`cursor install\|uninstall`). |
| **Antigravity CLI (`agy`) & Antigravity IDE** | `.antigravity-plugin/`, `.agents/rules/open-rattle.md`, `skills/`, `AGENTS.md` | Native Antigravity plugin manifest, workspace rule file, and portable skills. |
| **Muse Code** | `.muse-plugin/`, `AGENTS.md` | Native Muse Code plugin manifest plus root instructions. |
| **Pi agent harness** | `pi-extension/`, `skills/`, `AGENTS.md` | Native extension adapter with mode switching, commands, and lifecycle hooks. |
| **Oh My Pi (`omp`)** | `pi-extension/`, `skills/`, `AGENTS.md` | Reuses the Pi extension adapter plus skills and `AGENTS.md`. |
| **Kimi Code** | `.kimi-plugin/`, `commands/`, `skills/`, `AGENTS.md` | Plugin manifest exposing commands and skills. |
| **Kilo Code** | `.opencode/`, `skills/`, `AGENTS.md` | Instruction & OpenCode-compatible skill layout. |
| **Gemini CLI** | `gemini-extension.json`, `GEMINI.md`, `commands/`, `skills/`, `AGENTS.md` | Native extension manifest, Gemini context file, commands, and skills (no `hooks/hooks.json` — see note below). |
| **Qwen Code** | `gemini-extension.json`, `GEMINI.md`, `skills/`, `AGENTS.md` | Gemini-compatible extension/instructions and skills. |
| **Qoder (plugin + rule-only)** | `.qoder-plugin/`, `hooks/qoder-hooks.json`, `.qoder/rules/open-rattle.md`, `commands/`, `skills/` | Full plugin with Qoder lifecycle hooks, or zero-binary rule-only mode via `.qoder/rules/open-rattle.md`. |
| **Devin CLI** | `.devin-plugin/`, `commands/`, `skills/`, `AGENTS.md` | Native plugin manifest, commands, and skills. |
| **OpenClaw** | `.openclaw/skills/`, `AGENTS.md` | Pre-packaged OpenClaw skills directory plus root instructions. |
| **Grok Build** | `.grok-plugin/`, `commands/`, `skills/`, `AGENTS.md` | Plugin manifest with commands and skills. |
| **Goose** | `plugin.json`, `skills/`, `AGENTS.md` | Root plugin manifest, skills, and instruction file. |
| **Skills CLI (`npx skills add`)** | `skills/`, `commands/` | Universal portable skill distribution across Skills-CLI-compatible agents. |
| **Windsurf** | `.windsurf/rules/open-rattle.md` | Zero-binary Cascade rule file. |
| **Cline (extension & CLI)** | `.clinerules/open-rattle.md` | Zero-binary rule file shared by extension and CLI. |
| **GitHub Copilot Chat** | `.github/copilot-instructions.md` | Zero-binary repo-wide instruction file. |
| **Kiro** | `.kiro/steering/open-rattle.md` | Zero-binary Kiro steering document. |
| **Zed** | `AGENTS.md` | Root instruction file. |
| **CodeWhale** | `AGENTS.md`, `skills/` | Root instruction file (plus optional skills). |
| **VS Code + Codex extension** | `AGENTS.md`, `skills/` | Root instruction file (plus optional skills). |
| **JetBrains Junie** | `AGENTS.md` | Root instruction file. |
| **Amp** | `AGENTS.md` | Root instruction file. |
| **Jules** | `AGENTS.md` | Root instruction file. |
| **Factory Droid** | `AGENTS.md` | Root instruction file. |
| **Command Code** | `AGENTS.md` | Root instruction file. |
| **Freebuff CLI** | `AGENTS.md` | Root instruction file. |
| **DeepSeek Harness (`dsh`)** | `AGENTS.md`, `skills/` | Root instruction file (plus optional skills). |

### Shared Verification & Utility Files

| Path | Role |
| --- | --- |
| `hooks/rattle-selftest.js` | Deterministic 18-scenario self-test harness verifying anti-cheat guards, `Stop` re-execution, and honest escalation (`open-rattle selftest`). |
| `hooks/rattle-statusline.sh` / `hooks/rattle-statusline.ps1` | Cross-platform Claude Code statusline badge helpers printing `[RATTLE:<MODE>]`. |
| `scripts/cursor-hooks.js` | Safe merge installer/uninstaller for `~/.cursor/hooks.json` and `.cursor/hooks.json`. |
| `scripts/uninstall.js` | Safe cleanup helper for locally registered `open-rattle` hooks and state. |

## Synced Rule Copies (7)

All 7 editor rule copies are checked verbatim against the canonical body of [`AGENTS.md`](../AGENTS.md) (ignoring optional YAML frontmatter):

1. `.cursor/rules/open-rattle.mdc` (frontmatter)
2. `.windsurf/rules/open-rattle.md`
3. `.clinerules/open-rattle.md`
4. `.agents/rules/open-rattle.md`
5. `.qoder/rules/open-rattle.md`
6. `.github/copilot-instructions.md`
7. `.kiro/steering/open-rattle.md` (frontmatter)

## Why `hooks/hooks.json` Is Intentionally Not Shipped

Gemini CLI automatically discovers and loads a root `hooks/hooks.json` file whenever it loads an extension or workspace. Shipping `hooks/hooks.json` would trigger unintended auto-discovery, collide with host-named hook files (`hooks/claude-codex-hooks.json`, `hooks/copilot-hooks.json`, `hooks/cursor-hooks.json`, `hooks/qoder-hooks.json`), and risk schema mismatches across agents. Keeping hook definitions strictly under host-named files prevents accidental double registration and silent failures.

## Zero-Drift SSOT Pipeline

Maintainers never hand-edit duplicate rules, mirrors, or version numbers. The repository enforces parity through one deterministic pipeline:

| Command | What it runs |
| --- | --- |
| `npm run sync` | Regenerates derived rule copies (7), host mirrors (e.g. `.hermes-plugin/`), and `.openclaw/skills/` from SSOT sources. |
| `npm run check` | Runs `check:rules`, `check:versions`, `check:manifests`, and `selftest` (18 anti-cheat & contract scenarios). |
| `npm run check:rules` | Confirms all 7 rule copies match `AGENTS.md` and all required invariants appear in `AGENTS.md` and `SKILL.md`. |
| `npm run check:versions` | Confirms every target listed in `.version-bump.json` shares the exact pinned `X.Y.Z` version (and matches git tag on tag pushes). |
| `npm run bump` | Bumps the pinned version atomically across every manifest listed in `.version-bump.json`. |
| `npm test` | Runs Node test suites and `pi-extension` tests. |

## Adapter Rule

Every host adapter must obey three invariants:

1. **No forked policy.** Adapters translate host schemas (manifest keys, hook event names, exit codes, rule frontmatter) and delegate all contract rules, mode semantics, and anti-cheating checks to the shared core (`AGENTS.md`, `skills/`, and the shared Node.js hook modules).
2. **Graceful degradation.** Hosts without lifecycle hooks still receive the full Layer 1 contract discipline (`requires`/`ensures`/`invariant`, small trusted core, open-goal loop, anti-cheating rules, 3-line verdict).
3. **Preserve sibling configuration.** Installers and uninstallers (including `scripts/cursor-hooks.js` and `scripts/uninstall.js`) only add or remove `open-rattle` entries and never clobber unrelated hooks or settings.

## Portable Behavior (6 Skills + `AGENTS.md`)

All hosts with skill/command support expose the same portable contract surface:

| Artifact | Portable Behavior |
| --- | --- |
| `AGENTS.md` | Always-on baseline: contract-first declarations (`requires`/`ensures`/`invariant`), small trusted core, open-goal verification loop, anti-cheating invariants, and the 3-line `Verified:` / `Open goals:` / `Axioms:` verdict. |
| `skills/open-rattle` (`/open-rattle`) | Core mode controller (`lite`, `full`, `strict`, `off`, `default <mode>`), worked examples, 5 Rattle-like pillars, and optional `.rattle/contract.json` / `rattle.toml` reference. |
| `skills/open-rattle-spec` (`/open-rattle-spec`) | Drafts `requires`, `ensures` (`old -> new`), `invariants`, trust boundary/effects, `axioms`, and initial open goals before writing code. |
| `skills/open-rattle-verify` (`/open-rattle-verify`) | Inventories every open goal, runs real verification commands, refuses to close unverified goals, and emits the final 3-line verdict. |
| `skills/open-rattle-audit` (`/open-rattle-audit`) | Read-only adversarial review hunting weakened `ensures`, silently tightened `requires`, skipped/cheating tests, suppressions, vacuous assertions, and hidden axioms. |
| `skills/open-rattle-axioms` (`/open-rattle-axioms`) | Isolates the trusted computing base boundary and enumerates external assumptions into an explicit `Axioms:` list. |
| `skills/open-rattle-help` (`/open-rattle-help`) | Concise reference card for modes, the 6 commands, executable contracts, hooks, CLI subcommands, and environment variables. |
