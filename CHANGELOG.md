# Changelog

All notable changes to `open-rattle` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - Unreleased (`main`)

> **Status:** `0.2.0` is under active development on `main`. It is **not yet tagged** and **not yet published to npm**.

### Added

- **Zero-binary multi-agent rebuild:** Replaced the Rust single-binary runtime with a zero-dependency Node.js CLI (`bin/open-rattle.js`) and portable hook suite (`hooks/`), keeping all versioned manifests strictly pinned at `0.2.0`.
- **25+ agent adapter parity:** Unified SSOT synchronization (`npm run sync`) from `AGENTS.md`, `skills/*/SKILL.md`, and `plugin.yaml` across Claude Code, Codex, OpenCode, Oh My OpenCode (OmO), Hermes, Pi, Gemini CLI, Cursor, Windsurf, Cline, Copilot, Devin, Grok, Kimi, Qoder, Kiro, Antigravity, Muse, OpenClaw, and more.
- **Tier-1 parity:** Full lifecycle hook support (`SessionStart`, `SubagentStart`, `UserPromptSubmit`, `PreToolUse`, `Stop`), compaction-survival anchors, and cross-host payload formatting for Claude Code, Codex, OpenCode, OmO, and Hermes.
- **24-scenario `selftest` engine:** `open-rattle selftest` runs end-to-end PreToolUse anti-cheating and Stop-gate scenarios against temporary fixtures with zero external dependencies.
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
