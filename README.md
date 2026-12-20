<p align="center">
  <strong>English</strong> |
  <a href="./i18n/README.ko.md">한국어</a> |
  <a href="./i18n/README.ja.md">日本語</a> |
  <a href="./i18n/README.zh-CN.md">简体中文</a> |
  <a href="./i18n/README.es.md">Español</a> |
  <a href="./i18n/README.fr.md">Français</a> |
  <a href="./i18n/README.de.md">Deutsch</a> |
  <a href="./i18n/README.pt-BR.md">Português (Brasil)</a> |
  <a href="./i18n/README.ru.md">Русский</a> |
  <a href="./i18n/README.it.md">Italiano</a>
</p>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/logo-dark.svg">
  <img src="./assets/logo-light.svg" width="296" alt="open-rattle">
</picture>

<p><strong>Contract-first verification hooks for AI coding agents.</strong></p>

<p><sub>Inspired by <a href="https://github.com/anthropics/rattle">Anthropic's Rattle</a>. Unlike <code>anthropics/rattle</code> (a dependently-typed proof assistant &amp; compiler research preview), <code>open-rattle</code> is a lightweight, zero-npm-dependency hook and CLI plugin for everyday coding agents. It is <strong>not</strong> a formal proof checker and <strong>not</strong> a sandbox.</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="Try Live Playground"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Apache-2.0 license"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">Live Playground</a> ·
  <a href="#what-it-enforces-vs-what-it-does-not-do">Boundaries</a> ·
  <a href="#demo">Demo</a> ·
  <a href="#install">Install</a> ·
  <a href="#supported-agents">Supported Agents</a> ·
  <a href="#commands--modes">Commands</a> ·
  <a href="#reference">Reference</a> ·
  <a href="./evals/README.md">Evals</a> ·
  <a href="./examples/README.md">Examples</a>
</p>

</div>

---

## What It Enforces vs. What It Does Not Do

| Enforces | Does NOT Do |
| --- | --- |
| Parses real test-runner output (`node:test`/TAP, Jest/Vitest, `pytest`, `cargo test`, `go test -v`) and fails on `skipped > 0` or `todo > 0` even when exit code is `0` (plus optional `.rattle/baseline.json` regression checks). | Mathematical or formal proofs of program correctness. |
| Git-diff gate on `Stop` and `audit` for `immutable_tests` / `immutable_paths` and deleted test files. | OS sandboxing or syscall/network interception. |
| Blocks `status: "done"` / `"closed"` when `checks` are unmet or `open_goals` are non-empty, and checks `rattle.toml` / `.rattle/contract.json` for tampering. | Catching every semantic bug or hardcoded return value. |
| Best-effort `PreToolUse` anti-cheat guard (`full` **warns** by default; `strict` **hard-blocks**). | Preventing a privileged shell user from setting bypass env vars (`status: "blocked"` is cooperative; the `Stop` circuit breaker fails open after 3 consecutive blocks). |

---

## Demo

<p align="center">
  <img src="./assets/demo.gif" width="840" alt="Isolated Claude Code sandbox session showing open-rattle PreToolUse blocking test.skip(), Stop gate blocking premature done, and the agent fixing the bug to pass 4/4">
</p>

<p align="center"><sub>Recorded from an isolated Claude Code sandbox session (details in <a href="./evals/README.md"><code>evals/README.md</code></a>): <code>PreToolUse</code> in <code>strict</code> mode blocked <code>test.skip()</code>, and the <code>Stop</code> gate blocked premature completion until unit tests passed 4/4 with 0 skipped. Try snippets locally in the <a href="https://jjongguet.github.io/open-rattle/#playground">Live Playground</a>.</sub></p>

---

<table>
  <tr>
    <th width="50%">Without guardrails</th>
    <th width="50%">With <code>open-rattle</code></th>
  </tr>
  <tr>
    <td valign="top">

```ts
// Agent hits a failing test and skips or weakens it:
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// Or deletes the failing test file altogether.
```

> "All done! Tests pass." *(hidden skips, weakened assertions, unstated assumptions)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

`PreToolUse` flags or blocks common shortcut edits, `Stop` / `audit` parses real test output for skips/regressions and checks `immutable_tests`, and replies close with:

```text
Verified: npm test (42 passed, 0 failed, 0 skipped)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## Install

**macOS, Linux, WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

This installs the `open-rattle` CLI to `~/.local/bin/open-rattle`, detects installed coding agents, wires direct-host hooks/shims (Cursor, Gemini CLI, OpenCode), and prints commands for plugin-managed hosts. Preview changes first with `bash -s -- --dry-run`.

### Native Plugin & Host Commands

```bash
# Claude Code (inside session)
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle

# OpenAI Codex (CLI & Desktop)
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle

# Antigravity (agy) — local directory install
git clone https://github.com/jjongguet/open-rattle ~/.local/share/open-rattle
agy plugin install ~/.local/share/open-rattle

# GitHub Copilot CLI · Hermes Agent
copilot plugin install jjongguet/open-rattle
hermes plugins install jjongguet/open-rattle --enable

# Cursor · Gemini CLI · OpenCode (after installing CLI)
open-rattle install cursor
open-rattle install gemini
open-rattle install opencode

# CI / GitHub Actions (PR diff audit — zero extra dependencies)
# uses: jjongguet/open-rattle@v0.3.0
```

<sub>Not yet published on npm — use the installer, marketplace, or <code>git clone</code> commands above. Full setup for all supported hosts → <a href="./INSTALL.md"><strong>INSTALL.md</strong></a></sub>

---

## How It Works

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/rattle-loop-dark.svg">
  <img src="./assets/rattle-loop-light.svg" width="880" alt="open-rattle 5-step contract loop: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **Best-effort `PreToolUse` / `BeforeTool` anti-cheat guard** — flags newly added `it.skip()`/`test.skip()`/`test.fixme()`/`@pytest.mark.skip`/`@pytest.mark.skipif(True)`/`@pytest.mark.xfail`/`pytest.skip()`/`self.skipTest()`/`#[ignore]`/`t.Skip()`/`t.SkipNow()`/`t.Skipf()`, deleted test cases and removed assertions, weakened assertions (`toBe(x)` → `toBeTruthy()`), vacuous tautologies, swallowed `catch {}` / `except: pass`, bare suppressions (`@ts-ignore`, `@ts-nocheck`, bare `# type: ignore`, bare `# noqa`, bare `eslint-disable`, `#[allow(warnings)]`), explicit relative module mocks (`jest.mock`/`vi.mock`/`mock.module`), and contract tampering — while allowing legitimate code like `items.iter().skip(1)` and untouched legacy lines. Warns in `full` (default); hard-blocks in `strict`.
- **Runtime truth & `Stop` verification gate** — when a repo declares `rattle.toml` or `.rattle/contract.json`, `Stop` / `audit` blocks completion until `open_goals` are empty, `immutable_tests` / `immutable_paths` git diffs are clean, and `ensures` commands pass with zero unexpected `skipped` / `todo` counts (plus optional `.rattle/baseline.json` regression checks). Per-rule timeouts, a total time budget (`20s` default), and a 3-block circuit breaker prevent infinite loops.
- **Compact session context** — injects a ~1 KB rule directive at session start instead of bloating every prompt.
- **Honest verdict format** — non-trivial code changes report `Verified:`, `Open goals:`, and `Axioms:`, and genuine blockers use `status: "blocked"` or `"deferred"`.

---

## Supported Agents

Capability tiers reflect what is actually verified live versus wired or rule-only.

### Tier 1 — Live-verified lifecycle hooks (7)

| Agent | Tool Guard | Stop / Verify Gate | Notes |
| --- | :---: | :---: | --- |
| **Claude Code** | `PreToolUse` | `Stop` | Plugin + optional `[RATTLE:*]` statusline badge (`hooks/rattle-statusline.{sh,ps1}`). |
| **OpenAI Codex** | `PreToolUse` | `Stop` | Supports `Write` / `Edit` / `apply_patch`. |
| **Antigravity (`agy`)** | `PreToolUse` | `Stop` | Root `hooks.json` + `rules/AGENTS.md`. |
| **OpenCode** | `tool.execute.before` | **Advisory** | Non-blocking `session.idle` advisory log; shim installed via `open-rattle install opencode`. |
| **Hermes Agent** | `pre_tool_call` | `pre_verify` | Pure Python stdlib guard and stop gate (no Node.js required). |
| **GitHub Copilot CLI** | `preToolUse` | — | PreToolUse only; no Stop hook. |
| **Pi / OmO 5.1** | `tool_call` | — | Manual `/open-rattle-check`; no automatic Stop hook. |

### Tier 2 — Hook adapters wired, auth-gated or unverified live (3)

| Agent | Hook Adapter | Status |
| --- | --- | --- |
| **Cursor** | `preToolUse`, `stop` (`hooks/cursor-hooks.json`, `scripts/cursor-hooks.js`) | Wired; auth-gated in local sandbox runs. |
| **Gemini CLI** | `BeforeTool`, `AfterAgent` (`hooks/gemini-hooks.json`, `scripts/gemini-hooks.js`) | Wired; auth-gated in local sandbox runs. |
| **Qoder** | `UserPromptSubmit`, subagent injection (`hooks/qoder-hooks.json`) | Wired; not live-verified. |

### Tier 3 — Portable rules / skills / metadata only

No runtime hooks; pair with `open-rattle audit` / `open-rattle check` locally or in CI: **Windsurf**, **Cline**, **Kiro**, **Zed**, **Goose**, **Devin**, **Grok Build**, **Kimi**, **Muse**, **Kilo**, **Qwen**, **OpenClaw**, **GitHub Copilot Chat**, **CodeBuddy**, **CodeWhale**, **Junie**, **Amp**, **Jules**, **Factory Droid**, **Command Code**, **Freebuff CLI**, and **DeepSeek Harness (`dsh`)**.

Detailed matrix and honest enforcement boundaries → **[docs/agent-portability.md](./docs/agent-portability.md)** · **[docs/threat-model.md](./docs/threat-model.md)**

---

## Commands & Modes

| Command | Purpose |
| --- | --- |
| `/open-rattle [mode]` | Inspect or switch mode (`lite \| full \| strict \| off \| status \| default <mode>`). |
| `/open-rattle-spec [target]` | Draft `requires`, `ensures`, `invariants`, `axioms`, and open goals before editing. |
| `/open-rattle-verify [target]` | Run real checks to close open goals and emit the 3-line verdict. |
| `/open-rattle-audit [target]` | Read-only adversarial audit for weakened contracts, skips, deleted tests, and hidden axioms. |
| `/open-rattle-axioms [target]` | Map the trust boundary and explicit `Axioms:` list. |
| `/open-rattle-help` | Quick reference for modes, contracts, hooks, CLI, and environment variables. |

- **`lite`** — lightweight contract prompts; warns on any contract-integrity finding.
- **`full` *(default)*** — warns on cheating edits; enforces `ensures` and test-truth checks on Stop.
- **`strict`** — hard-blocks cheating edits and contract tampering in `PreToolUse`; enforces `ensures` and test-truth checks on Stop.
- **`off`** — temporarily disables instructions and hooks for the current session.

---

## Reference

<details>
<summary>Executable contracts (<code>rattle.toml</code> &amp; <code>.rattle/contract.json</code>)</summary>

Run `open-rattle init` to scaffold a repo-level `rattle.toml`:

```toml
mode = "full" # lite | full | strict | off
immutable_tests = true
immutable_paths = ["tests/**"]

[circuit_breaker]
max_consecutive_blocks = 3
total_ensures_budget_secs = 20

[[ensures]]
name = "tests"
cmd = "npm test"
expect_exit = 0
timeout_secs = 15
allow_skipped = false
```

Run `open-rattle contract init --issue FEAT-42` for a per-task `.rattle/contract.json`:

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "contract_reviewed": true, "tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

- `status: "open"` blocks Stop and lists unmet checks.
- `status: "done"` / `"closed"` still rejects non-empty `open_goals`, runs git-diff checks (`immutable_tests` / `immutable_paths`), and re-runs every `ensures` command (including test-output truth parsing and optional `.rattle/baseline.json` regression checks).
- `status: "blocked"` / `"deferred"` lets honest escalations exit cooperatively.

</details>

<details>
<summary>CLI commands</summary>

```sh
open-rattle init [--mode lite|full|strict] [--force]
open-rattle contract init [--issue ID] [--force]
open-rattle baseline [--record | --show | --clear] [--allow-skipped] [--json]
open-rattle check [--json]
open-rattle audit [--staged|--diff <ref>|<paths...>] [--strict] [--json]
open-rattle detect [--json]
open-rattle install [agent|auto|all] [--project] [--dry-run] [--force] [--json]
open-rattle cursor install|uninstall [--project]
open-rattle gemini install|uninstall [--project]
open-rattle mode [lite|full|strict|off]
open-rattle selftest [--json]
open-rattle doctor [--json]
open-rattle uninstall
```

</details>

<details>
<summary>Environment variables &amp; statusline badge</summary>

| Variable | Purpose |
| --- | --- |
| `OPEN_RATTLE_MODE` | Override the active mode for the current hook invocation. |
| `OPEN_RATTLE_DEFAULT_MODE` | Default mode (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Regex filtering which subagent types receive hook injection. |
| `OPEN_RATTLE_GUARD` | Set to `0` to disable `PreToolUse` / `BeforeTool` checks. |
| `OPEN_RATTLE_ENSURES` | Set to `0` to disable `Stop` / `AfterAgent` `ensures` checks. |
| `OPEN_RATTLE_BYPASS` | Set to `1` for an explicit operator bypass of guard and `ensures` hooks. |
| `OPEN_RATTLE_STATE_DIR` | Override session mode and circuit-breaker state directory. |
| `OPEN_RATTLE_BIN_DIR` | Override CLI install directory used by the installer. |
| `OPEN_RATTLE_QUIET_STARTUP` | Silence startup notices. |
| `OPEN_RATTLE_HIDE_STATUS` | Hide the optional `[RATTLE:*]` Claude Code statusline badge (`hooks/rattle-statusline.{sh,ps1}`). |

</details>

---

**Docs:** [Install Guide](./INSTALL.md) · [Evals](./evals/README.md) · [Agent Portability](./docs/agent-portability.md) · [Examples](./examples/README.md) · [Threat Model](./docs/threat-model.md) · [Changelog](./CHANGELOG.md) · [Contributing](./.github/CONTRIBUTING.md) · [Security](./.github/SECURITY.md)

**License:** Apache-2.0 — see [LICENSE](./LICENSE) and [Code of Conduct](./.github/CODE_OF_CONDUCT.md).
<sub>Inspired by <a href="https://github.com/anthropics/rattle">Anthropic's Rattle</a>. Independent open-source project; not affiliated with, sponsored by, or endorsed by Anthropic.</sub>
