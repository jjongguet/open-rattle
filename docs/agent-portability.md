# Agent Portability Matrix

`open-rattle` (`0.3.0`) follows a single-source-of-truth (SSOT) adapter design: contract rules, the 5 pillars, modes, and anti-cheating invariants live once in [`AGENTS.md`](../AGENTS.md) and [`skills/`](../skills/open-rattle/SKILL.md), and every host artifact below is a thin manifest, rule copy, or bridge over that shared core.

See [INSTALL.md](../INSTALL.md) for step-by-step setup and uninstall instructions, [README.md](../README.md) for the overview, and [threat-model.md](./threat-model.md) for honest enforcement boundaries.

## Honest 3-Tier Capability Matrix

Capabilities are grouped into three honest tiers so you know what has been live-verified with lifecycle hooks, what is wired but auth-gated or unverified live, and what ships rules/skills/metadata only (pair with CLI `open-rattle audit` / `check` in CI).

### Tier 1 — Live-verified lifecycle hooks (7)

| Host / Ecosystem | Layer 1 (Rules/Skills/Commands) | Tool Guard (`PreToolUse`) | Stop / Verify Gate | CLI `audit` / `check` | Notes |
| --- | :---: | :---: | :---: | :---: | --- |
| **Claude Code** | ✅ | ✅ (`PreToolUse`) | ✅ (`Stop`) | ✅ | Full plugin: `.claude-plugin/`, `hooks/claude-codex-hooks.json`, `commands/`, `skills/`, `AGENTS.md`, optional `[RATTLE:*]` statusline badge (`hooks/rattle-statusline.{sh,ps1}`). |
| **OpenAI Codex (CLI & Desktop)** | ✅ | ✅ (`PreToolUse`: `Write`/`Edit`/`apply_patch`) | ✅ (`Stop`) | ✅ | `.codex-plugin/`, `.agents/plugins/`, `hooks/claude-codex-hooks.json`, `skills/`, `AGENTS.md`. |
| **Antigravity CLI (`agy`) & IDE** | ✅ (`rules/AGENTS.md`) | ✅ (`PreToolUse`, camelCase protojson) | ✅ (`Stop`, `decision: "continue"`) | ✅ | `.antigravity-plugin/`, root `hooks.json`, `rules/AGENTS.md`, `adapters/rules/antigravity/open-rattle.md`, `skills/`, `AGENTS.md`. |
| **OpenCode (V2 & V1)** | ✅ (`context`/`compaction`/`generate`) | ✅ (`tool.execute.before`: `edit` `oldString`/`newString`, `patch`/`patchText`) | **Advisory** (non-blocking `session.idle` log) | ✅ | `.opencode/`, `commands/`, `skills/`, `AGENTS.md`. Install via `open-rattle install opencode` (or `--project`) for a marked `.opencode/plugins/open-rattle.js` ESM re-export shim (auto-discovered by OpenCode 1.19+). |
| **Hermes Agent** | ✅ (`Path` skill registration, `defaultMode` interop) | ✅ (`pre_tool_call`, `action: "block"`, pure Python stdlib) | ✅ (`pre_verify` stop gate) | ✅ | Root `plugin.yaml` + `__init__.py` and `.hermes-plugin/` mirror; guard and `pre_verify` run with zero Node.js dependency. |
| **GitHub Copilot CLI** | ✅ | ✅ (`preToolUse`, `permissionDecision: "deny"`) | — | ✅ | `.github/plugin/`, `hooks/copilot-hooks.json` (session/prompt injection + `preToolUse` only; no Stop hook), `commands/`, `skills/`. |
| **Pi / OmO 5.1 (`omp`)** | ✅ (`session_compact` safe) | ✅ (`tool_call`: `block` in `strict`, `warn` in `full`) | — (`/open-rattle-check` manual command) | ✅ | Reuses `pi-extension/` (+ `skills/`, `AGENTS.md`). OpenCode-based OmO editions / `oh-my-opencode-slim` load `.opencode/plugins/` instead. |

### Tier 2 — Hook adapters wired, auth-gated or unverified live (3)

| Host / Ecosystem | Layer 1 | Hook Adapter | Status | Notes |
| --- | :---: | --- | --- | --- |
| **Cursor** | ✅ | `preToolUse` (`permission: "deny"`), `stop` (`./hooks/rattle-ensures.js`) | Auth-gated | `.cursor-plugin/` marketplace manifest (relative `./hooks/*.js` paths), `adapters/rules/cursor/open-rattle.mdc`, `hooks/cursor-hooks.json`, `scripts/cursor-hooks.js`. |
| **Gemini CLI** | ✅ | `BeforeTool`, `AfterAgent`, `BeforeAgent`, `SubagentStart` | Auth-gated | `gemini-extension.json`, `hooks/gemini-hooks.json` (ms timeouts: `8000–25000`), `scripts/gemini-hooks.js`, `commands/`, `skills/`, `AGENTS.md` (no `hooks/hooks.json` — see note below). |
| **Qoder** | ✅ | `UserPromptSubmit` + `task`/`Task` subagent injection | Unverified live | `.qoder-plugin/`, `hooks/qoder-hooks.json`, `adapters/rules/qoder/open-rattle.md`, `commands/`, `skills/`. |

### Tier 3 — Portable rules, skills & metadata only (no runtime hooks)

Pair these hosts with CLI `open-rattle audit` and `open-rattle check` locally or in CI:

| Host / Ecosystem | Artifact |
| --- | --- |
| **Windsurf** | `adapters/rules/windsurf/open-rattle.md` (Cascade rule) |
| **Cline (extension & CLI)** | `adapters/rules/cline/open-rattle.md` |
| **Kiro** | `adapters/rules/kiro/open-rattle.md` |
| **GitHub Copilot Chat** | `.github/copilot-instructions.md` |
| **CodeBuddy** | `.claude-plugin/`, `commands/`, `skills/`, `AGENTS.md` (hook compatibility unverified) |
| **Muse Code** | `.muse-plugin/plugin.json`, `.muse-plugin/marketplace.json`, `AGENTS.md` |
| **Kimi Code** | `.kimi-plugin/`, `commands/`, `skills/`, `AGENTS.md` |
| **Kilo Code** | `.opencode/`, `skills/`, `AGENTS.md` |
| **Qwen Code** | `gemini-extension.json`, `skills/`, `AGENTS.md` |
| **Devin CLI** | `.devin-plugin/`, `commands/`, `skills/`, `AGENTS.md` |
| **OpenClaw** | `.openclaw/skills/`, `AGENTS.md` |
| **Grok Build** | `.grok-plugin/`, `commands/`, `skills/`, `AGENTS.md` |
| **Goose** | Root `plugin.json`, `skills/`, `AGENTS.md` |
| **Skills CLI (`npx skills add`)** | Portable `skills/` and `commands/` pack |
| **Zed / CodeWhale / VS Code + Codex / JetBrains Junie / Amp / Jules / Factory Droid / Command Code / Freebuff CLI / DeepSeek Harness (`dsh`)** | Root `AGENTS.md` (+ optional `skills/`) |

*(Legend: `✅` implemented and live-verified where listed in Tier 1 · `Advisory` logs status without blocking exit · `—` not implemented in that host runtime.)*

### Shared Verification, Docs & Utility Files

| Path | Role |
| --- | --- |
| `hooks/rattle-selftest.js` | Deterministic **40-scenario** self-test harness verifying anti-cheat guards (including `.iter().skip()` allow, deleted tests, weakened assertions, `apply_patch` via `patch`/`command`/`input`, Copilot `old_str`/`new_str`, OpenCode `edit` `oldString`/`newString` & `patch`, Hermes V4A `patch`, `# noqa`, `t.SkipNow`, `self.skipTest(`, vacuous `or` assert), `Stop` re-execution (`open_goals` on `"done"`, test-truth checks, `immutable_tests`), and honest escalation (`open-rattle selftest`). |
| `scripts/live-sandbox-test.js` | Isolated temp-dir end-to-end live sandbox runner (`npm run test:live`) exercising real installed CLIs without modifying user home config dirs (unauthenticated CLIs are skipped honestly). |
| `scripts/pr-governance.js` / `scripts/discord-notify.js` | Trusted `main` `workflow_run` / `pull_request_review` gate (`owner-approval-gate`) and fail-open `#product-logs-open-rattle` Discord OSS alerts. |
| `hooks/rattle-statusline.sh` / `hooks/rattle-statusline.ps1` | Cross-platform Claude Code statusline badge helpers printing `[RATTLE:<MODE>]`. |
| `scripts/cursor-hooks.js` | Safe merge installer/uninstaller for `~/.cursor/hooks.json` and `.cursor/hooks.json`. |
| `scripts/gemini-hooks.js` | Safe merge installer/uninstaller for `~/.gemini/settings.json` and `.gemini/settings.json`. |
| `scripts/check-doc-links.js` | Validates relative file links and `#anchor` heading references across markdown docs (`npm run check:docs`). |
| `scripts/uninstall.js` | Safe cleanup helper for locally registered `open-rattle` hooks and state. |
| `after-install.md` | Post-install quickstart note surfaced by Hermes Agent after setup. |
| `.muse-plugin/marketplace.json` | Muse Code marketplace discovery manifest alongside `.muse-plugin/plugin.json`. |

## Synced Rule Copies (8)

All 8 editor rule copies are checked verbatim against the canonical body of [`AGENTS.md`](../AGENTS.md) (ignoring optional YAML frontmatter):

1. `adapters/rules/cursor/open-rattle.mdc` (frontmatter)
2. `adapters/rules/windsurf/open-rattle.md`
3. `adapters/rules/cline/open-rattle.md`
4. `adapters/rules/antigravity/open-rattle.md`
5. `adapters/rules/qoder/open-rattle.md`
6. `adapters/rules/kiro/open-rattle.md` (frontmatter)
7. `.github/copilot-instructions.md`
8. `rules/AGENTS.md`

## Why `hooks/hooks.json` Is Intentionally Not Shipped

Gemini CLI automatically discovers and loads a root `hooks/hooks.json` file whenever it loads an extension or workspace. Shipping `hooks/hooks.json` would trigger unintended auto-discovery, collide with host-named hook files (`hooks/claude-codex-hooks.json`, `hooks/copilot-hooks.json`, `hooks/cursor-hooks.json`, `hooks/qoder-hooks.json`), and risk schema mismatches across agents. Keeping hook definitions strictly under host-named files prevents accidental double registration and silent failures.

## Zero-Drift SSOT Pipeline

Maintainers never hand-edit duplicate rules, mirrors, or version numbers. The repository enforces parity through one deterministic pipeline:

| Command | What it runs |
| --- | --- |
| `npm run sync` | Regenerates derived rule copies (8), host mirrors (e.g. `.hermes-plugin/`), and `.openclaw/skills/` from SSOT sources. |
| `npm run check` | Runs `check:rules`, `check:versions`, `check:manifests`, `check:docs`, and `selftest` (40 anti-cheat & contract scenarios). |
| `npm run check:rules` | Confirms all 8 rule copies match `AGENTS.md` and all 13 required invariants appear in `AGENTS.md` and `SKILL.md`. |
| `npm run check:docs` | Runs `scripts/check-doc-links.js` to confirm markdown relative file links and `#anchor` references stay valid. |
| `npm run check:versions` | Confirms every target listed in `.version-bump.json` shares the exact pinned `X.Y.Z` version (and matches git tag on tag pushes). |
| `npm run bump` | Bumps the pinned version atomically across every manifest listed in `.version-bump.json`. |
| `npm test` | Runs Node test suites and `pi-extension` tests. |

## Adapter Rule

Every host adapter must obey three invariants:

1. **No forked policy.** Adapters translate host schemas (manifest keys, hook event names, exit codes, rule frontmatter) and delegate all contract rules, mode semantics, and anti-cheating checks to the shared core (`AGENTS.md`, `skills/`, and the shared Node.js/Python hook modules).
2. **Graceful degradation.** Hosts without lifecycle hooks still receive the full Layer 1 contract discipline (`requires`/`ensures`/`invariant`, small trusted core, open-goal loop, anti-cheating rules, 3-line verdict) plus CLI `open-rattle audit` / `check`.
3. **Preserve sibling configuration.** Installers and uninstallers (including `scripts/cursor-hooks.js`, `scripts/gemini-hooks.js`, and `scripts/uninstall.js`) only add or remove `open-rattle` entries and never clobber unrelated hooks or settings.

## Portable Behavior (6 Skills + `AGENTS.md`)

All hosts with skill/command support expose the same portable contract surface:

| Artifact | Portable Behavior |
| --- | --- |
| `AGENTS.md` | Always-on baseline: contract-first declarations (`requires`/`ensures`/`invariant`), small trusted core, open-goal verification loop, anti-cheating invariants, compaction-survival anchor, and the 3-line `Verified:` / `Open goals:` / `Axioms:` verdict. |
| `skills/open-rattle` (`/open-rattle`) | Core mode controller (`lite`, `full`, `strict`, `off`, `status`, `default <mode>`), worked examples, 5 Rattle-like pillars, and optional `.rattle/contract.json` / `rattle.toml` reference. |
| `skills/open-rattle-spec` (`/open-rattle-spec`) | Drafts `requires`, `ensures` (`old -> new`), `invariants`, trust boundary/effects, `axioms`, and initial open goals before writing code. |
| `skills/open-rattle-verify` (`/open-rattle-verify`) | Inventories every open goal, runs real verification commands, refuses to close unverified goals, and emits the final 3-line verdict. |
| `skills/open-rattle-audit` (`/open-rattle-audit`) | Read-only adversarial review hunting weakened `ensures`, silently tightened `requires`, skipped/cheating tests, suppressions, vacuous assertions, and hidden axioms. |
| `skills/open-rattle-axioms` (`/open-rattle-axioms`) | Isolates the trusted computing base boundary and enumerates external assumptions into an explicit `Axioms:` list. |
| `skills/open-rattle-help` (`/open-rattle-help`) | Concise reference card for modes, the 6 commands, executable contracts, hooks, CLI subcommands, and environment variables. |
