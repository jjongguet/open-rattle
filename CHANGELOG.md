# Changelog

All notable changes to `open-rattle` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.1] - 2026-12-20

### Added

- **GitHub Action (`action.yml`):** Added a zero-dependency composite action that runs `cli/open-rattle.js audit` (and optional `check`) on pull requests or explicit paths, writes a step summary table, and exposes `audit_exit_code`.
- **Automated npm publishing CI:** Extended `.github/workflows/release.yml` with a Node 24 `publish-npm` job supporting both OIDC Trusted Publishing (`vars.NPM_TRUSTED_PUBLISHING == 'true'`) and `secrets.NPM_TOKEN`, gracefully emitting a setup notice when neither is configured.
- **Live multi-CLI sandbox E2E & benchmarks:** Added `scripts/live-sandbox-test.js` (`npm run test:live`) verifying **7/9 real agent CLIs live** (`claude 2.1.353`, `agy 1.6.1`, `codex 0.159.3`, `copilot 1.0.78`, `omo 5.1.8`, `opencode 1.19.6`, `hermes 0.19.0`) with path-redacted proof receipts, plus the `evals/` benchmark suite (`36/36`, `F1=1.000`).
- **Interactive GitHub Pages site & playground (`docs-site/`):** Deployed zero-dependency Swiss Minimalism product site with a live browser anti-cheat playground (`guard-browser.js`, verified 36/36 parity with `hooks/rattle-contract-guard.js`), accessible install tabs, copy buttons, and live multi-CLI matrix.
- **Hermes native `pre_verify` stop gate:** Added pure-Python stdlib `pre_verify` stop/verification hook backed by `.rattle/contract.json` and `rattle.toml` with circuit breaker support.
- **PR governance & Discord alerts:** Added zero-`pull_request_target` `owner-approval-gate` workflow (`workflow_run` + `pull_request_review`) and fail-open `#product-logs-open-rattle` Discord notifications (`scripts/discord-notify.js`).
- **Visual assets, YAML Issue Forms & governance:** Added `assets/demo.gif`, Blender 3D `assets/social-preview.png` (excluded from the npm tarball to keep it lean), structured `.github/ISSUE_TEMPLATE/*.yml` forms, and `CODEOWNERS`.

### Changed

- **Unscoped npm package:** Renamed the npm package from `@jjongguet/open-rattle` to `open-rattle` across manifests, help commands, docs, and tests; included `action.yml` in the package tarball while excluding demo/media-generation files and `docs-site/`.

### Fixed

- **OpenCode 1.19.6 live compatibility:** Added camelCase `oldString`/`newString` edit support in `hooks/rattle-contract-guard.js` and `__init__.py`, changed `scripts/install-agent.js` shim extension from `.mjs` to `.js` (auto-discovered by OpenCode 1.19+) with legacy marked `.mjs` cleanup, captured workspace `directory`/`worktree` in `.opencode/plugins/open-rattle.mjs`, and fixed `opencode.json` docs (`"plugin"` singular).
- **Hermes Agent 0.19.0 live compatibility:** Returned `{"action": "block", "message": ...}` from `pre_tool_call` (instead of silently ignored `{"block": true}`), added `"action": "rewrite"` to `pre_gateway_dispatch`, and added `oldString`/`newString` + V4A `patch` support.
- **Gemini CLI 0.74.1 hook schema:** Converted `hooks/gemini-hooks.json` timeouts from seconds to milliseconds (`8000–25000`), added `BeforeAgent` and `SubagentStart`, and enforced millisecond timeouts in `scripts/check-manifests.js`.
- **Codex / OmO / Copilot live payloads:** Added `apply_patch` via `tool_input.command` (Codex) and `tool_input.input` (OmO), Copilot `edit` (`old_str`/`new_str`) and `create` (`file_text`), root `plugin.json` hook path isolation, and `deleted-test-case` deduplication when replacing `test(` with `test.skip(`.
- **Antigravity (`agy`) plugin install command:** Updated `scripts/probe-agents.js`, `scripts/install-agent.js`, and `INSTALL.md` to use the supported local-directory syntax (`git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle && agy plugin install ~/.local/share/open-rattle`).

## [0.2.0] - 2026-12-20

> **Status:** GitHub Release `v0.2.0` is published via CI. npm publish awaits maintainer `npm login`.

### Added

- **Multi-agent rebuild:** Replaced the Rust single-binary runtime with a Node.js CLI (`cli/open-rattle.js`) and portable hook suite (`hooks/`), keeping all versioned manifests pinned at `0.2.0`.
- **Native hooks across 8 agents:** Full lifecycle guards and `ensures` checks for Claude Code, Codex, Cursor (`preToolUse` + `stop`), Antigravity (root `hooks.json` + `rules/AGENTS.md`), Gemini CLI (`hooks/gemini-hooks.json` + `scripts/gemini-hooks.js`), GitHub Copilot CLI (`preToolUse`), OpenCode, and Hermes.
- **Hardened anti-cheat guard:** Scoped `.skip()` to test runners (allowing Rust `.iter().skip(1)`), scoped suppression regexes by language and stripped string literals (0 false positives on self-audit), and added detection for deleted test cases, removed assertions, and weakened assertions (`toBe()` -> `toBeTruthy()`).
- **Compact session prompt & dogfooding:** Reduced session-start hook injection from ~8.6 KB to ~1 KB and added root `rattle.toml`.
- **One-line installer & 10-language docs:** Added `install.sh`, `install.ps1`, `open-rattle install --all`, clean `adapters/rules/` & `cli/` schema, and 10-language READMEs under `i18n/`.
- **25+ agent adapter parity:** Unified SSOT synchronization (`npm run sync`) from `AGENTS.md`, `skills/*/SKILL.md`, and `plugin.yaml` across Claude Code, Codex, OpenCode, Oh My OpenCode (OmO), Hermes, Pi, Gemini CLI, Cursor, Windsurf, Cline, Copilot, Devin, Grok, Kimi, Qoder, Kiro, Antigravity, Muse, OpenClaw, and more.
- **Tier-1 parity:** Full lifecycle hook support (`SessionStart`, `SubagentStart`, `UserPromptSubmit`, `PreToolUse`, `Stop`), compaction-survival anchors, and cross-host payload formatting for Claude Code, Codex, OpenCode, OmO, and Hermes.
- **27-scenario `selftest` engine:** `open-rattle selftest` runs end-to-end PreToolUse anti-cheating (including `.iter().skip()` allow, deleted tests, and weakened assertions) and Stop-gate scenarios against temporary fixtures with zero external dependencies.
- **Expanded CLI:** Added `audit`, `detect`, `install`, `contract init`, `doctor`, and `selftest` workflows.
- **Threat model & governance:** Added [`docs/threat-model.md`](docs/threat-model.md), [`.github/ISSUE_TEMPLATE/`](.github/ISSUE_TEMPLATE/), and this changelog.
- **Worked examples:** Added [`examples/`](examples/README.md) walkthroughs for TypeScript (`ts-ledger-transfer.md`), Python (`py-auth-guard.md`), Rust (`rust-parser-bounds.md`), and Go (`go-rate-limiter.md`).
- **Doc-link & anchor guard:** Added `scripts/check-doc-links.js` with GFM/Unicode (including Hangul) heading slugification and duplicate-anchor checks.

### Changed

- **Manifest hardening (`scripts/check-manifests.js`):** Expanded validation to cover `.muse-plugin/marketplace.json`, `after-install.md`, and strict host hook portability checks (no literal `OPEN_RATTLE_DIR`, no `commandWindows`, no raw `${CLAUDE_PLUGIN_ROOT}` / `${QODER_PLUGIN_ROOT}` / `$PLUGIN_ROOT/` shell interpolation).
- **PreToolUse & Stop hardening:** Added strict UTF-8 fatal decoding, BOM stripping, `O_NOFOLLOW` + 64-byte mode flag cap, hardlink refusal, atomic temp-rename writes, and `100ms` `vm` timeout for subagent matcher regexes.

## [0.1.0] - 2026-12-20

Preserved at git tag [`v0.1.0`](https://github.com/jjongguet/open-rattle/releases/tag/v0.1.0).

### Added

- Initial Rust single-binary CLI for deterministic `requires`/`ensures` verification (`open-rattle` rename from initial prototype, with macOS release runner fix).
