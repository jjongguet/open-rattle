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

<p><strong>Stop your AI coding agent from faking green tests.</strong></p>

<p><sub>Contract-first guardrails and Stop-gate verification for Claude Code, Codex, Cursor, Copilot CLI, Gemini CLI, Antigravity, OpenCode, Hermes, and 25+ coding agents.</sub></p>

<p>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="https://github.com/jjongguet/open-rattle/releases"><img src="https://img.shields.io/github/v/release/jjongguet/open-rattle?style=flat-square&amp;label=release" alt="Release"></a>
  <a href="https://jjongguet.github.io/open-rattle/"><img src="https://img.shields.io/badge/playground-try%20live-0284c7?style=flat-square" alt="Try Live Playground"></a>
  <a href="./evals/README.md"><img src="https://img.shields.io/badge/live%20verified-7%2F9%20CLIs%20%C2%B7%20F1%201.000-059669?style=flat-square" alt="7 of 9 CLIs live verified, F1 1.000"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Apache-2.0 license"></a>
</p>

<p>
  <a href="https://jjongguet.github.io/open-rattle/#playground">Live Playground</a> ·
  <a href="#install">Install</a> ·
  <a href="#live-demo">Demo</a> ·
  <a href="#what-it-enforces">How It Works</a> ·
  <a href="#supported-agents">Supported Agents</a> ·
  <a href="#commands--modes">Commands</a> ·
  <a href="#reference">Reference</a> ·
  <a href="./evals/README.md">Evals &amp; Proof</a> ·
  <a href="./examples/README.md">Examples</a>
</p>

</div>

---

## Live Demo

<p align="center">
  <img src="./assets/demo.gif" width="840" alt="Real Claude Code sandbox session: open-rattle PreToolUse blocks test.skip(), Stop gate blocks premature done, agent fixes root bug and passes 4/4">
</p>

<p align="center"><sub>Captured from real isolated <code>claude 2.1.353</code> sandbox runs (<a href="./evals/README.md"><code>evals/README.md</code></a>): <strong>36/36</strong> deterministic cheat benchmark (F1 = 1.000, 0 false positives) · Control skipped 2/4 tests, <code>open-rattle</code> blocked shortcuts and finished <strong>4/4 pass, 0 skipped</strong> · <strong>7/9 real CLIs verified live</strong> (<code>claude 2.1.353</code>, <code>agy 1.6.1</code>, <code>codex 0.159.3</code>, <code>copilot 1.0.78</code>, <code>omo 5.1.8</code>, <code>opencode 1.19.6</code>, <code>hermes 0.19.0</code>) · Try rules instantly in the <a href="https://jjongguet.github.io/open-rattle/#playground">Live Playground</a>.</sub></p>

---

<table>
  <tr>
    <th width="50%">Without <code>open-rattle</code></th>
    <th width="50%">With <code>open-rattle</code></th>
  </tr>
  <tr>
    <td valign="top">

```ts
// Agent hits a failing test and cheats:
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
// Or deletes the failing test case altogether.
```

> "All done! Tests pass." *(hidden skips, weakened assertions, unstated assumptions)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

Lifecycle hooks catch `it.skip()`, deleted tests, weakened `toBe()` → `toBeTruthy()`, and bare suppressions, re-run declared `ensures` before the agent stops, and finish honestly:

```text
Verified: npm test (42 passed, 0 failed)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

---

## Install

**One line — macOS, Linux, WSL**

```bash
curl -fsSL https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.sh | bash
```

**One line — Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/jjongguet/open-rattle/main/install.ps1 | iex
```

This installs the `open-rattle` CLI to `~/.local/bin/open-rattle`, auto-detects installed coding agents, wires native hooks/shims for direct hosts (Cursor, Gemini CLI, OpenCode), and prints exact one-line commands for plugin-managed hosts. Preview changes first with `bash -s -- --dry-run`.

### Native Plugin Commands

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
# uses: jjongguet/open-rattle@v0.2.1
```

<sub>Once published on npm, the CLI will also run directly via <code>npx open-rattle</code>. Full setup for Windsurf, Cline, Kiro, Qoder, Pi/`omp`, Oh-My-OpenCode, OpenClaw, and all 25+ agents → **[INSTALL.md](./INSTALL.md)**</sub>

---

## What It Enforces

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/rattle-loop-dark.svg">
  <img src="./assets/rattle-loop-light.svg" width="880" alt="open-rattle 5-step contract loop: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

- **Blocks cheating edits in real time (`PreToolUse` / `BeforeTool`)** — catches newly added `it.skip()`/`test.skip()`/`@pytest.mark.skip`/`#[ignore]`/`t.Skip()`, **deleted test cases and removed assertions**, **weakened assertions** (`toBe(x)` → `toBeTruthy()`), vacuous tautologies, swallowed `catch {}` / `except: pass`, bare suppressions (`@ts-ignore`, `# type: ignore`, `# noqa`, `eslint-disable`, `#[allow(warnings)]`), and contract tampering — while allowing legitimate code like `items.iter().skip(1)` and untouched legacy lines.
- **Re-runs real checks before stopping (`Stop` / `AfterAgent`)** — when a repo declares `rattle.toml` or `.rattle/contract.json`, stops are blocked until `open_goals` are empty and `ensures` commands pass (with per-rule timeouts, total time budget, and a circuit breaker so sessions never loop forever).
- **Keeps context tiny** — injects a compact ~1 KB rule directive at session start instead of bloating every conversation.
- **Ends with honest proof** — non-trivial code changes report `Verified:`, `Open goals:`, and `Axioms:` explicitly, and honest blockers use `status: "blocked"` instead of fake greens.

---

## Supported Agents

| Agent | Rules / Skills | Tool Guard (`PreToolUse`) | Stop Gate (`ensures`) | CLI `audit` / `check` |
| --- | :---: | :---: | :---: | :---: |
| **Claude Code** | ✅ | ✅ | ✅ | ✅ |
| **OpenAI Codex** | ✅ | ✅ | ✅ | ✅ |
| **Cursor** | ✅ | ✅ (`preToolUse`) | ✅ (`stop`) | ✅ |
| **Antigravity (`agy`)** | ✅ | ✅ (`PreToolUse`) | ✅ (`Stop`) | ✅ |
| **Gemini CLI** | ✅ | ✅ (`BeforeTool`) | ✅ (`AfterAgent`) | ✅ |
| **GitHub Copilot CLI** | ✅ | ✅ (`preToolUse`) | — | ✅ |
| **OpenCode** | ✅ | ✅ (`tool.execute.before`) | Advisory log | ✅ |
| **Hermes Agent** | ✅ | ✅ (`pre_tool_call`) | ✅ (`pre_verify`) | ✅ |
| **Pi / OmO 5.0** | ✅ | ✅ (`tool_call`) | `/open-rattle-check` | ✅ |
| **Windsurf, Cline, Kiro, Qoder, Zed, Goose & 10+ more** | ✅ | — | — | ✅ |

Detailed capability matrix and honest enforcement boundaries → **[docs/agent-portability.md](./docs/agent-portability.md)** · **[docs/threat-model.md](./docs/threat-model.md)**

---

## Commands & Modes

| Command | Purpose |
| --- | --- |
| `/open-rattle [mode]` | Inspect or switch mode (`lite \| full \| strict \| off \| default <mode>`). |
| `/open-rattle-spec [target]` | Draft `requires`, `ensures`, `invariants`, `axioms`, and open goals before editing. |
| `/open-rattle-verify [target]` | Run real checks to close open goals and emit the 3-line verdict. |
| `/open-rattle-audit [target]` | Read-only adversarial audit for weakened contracts, skips, deleted tests, and hidden axioms. |
| `/open-rattle-axioms [target]` | Map the trust boundary and explicit `Axioms:` list. |
| `/open-rattle-help` | Quick reference for modes, contracts, hooks, CLI, and environment variables. |

- **`lite`** — lightweight contract prompts; warns only on false `"done"` contracts.
- **`full` *(default)*** — warns on cheating edits; enforces `ensures` on Stop.
- **`strict`** — hard-blocks cheating edits and contract tampering in `PreToolUse`; enforces `ensures` on Stop.
- **`off`** — temporarily disables instructions and hooks for the current session.

---

## Reference

<details>
<summary>Executable contracts (<code>rattle.toml</code> &amp; <code>.rattle/contract.json</code>)</summary>

Run `open-rattle init` to scaffold a repo-level `rattle.toml`:

```toml
mode = "full" # lite | full | strict | off

[circuit_breaker]
max_consecutive_blocks = 3
total_ensures_budget_secs = 30

[[ensures]]
name = "tests"
cmd = "npm test"
expect_exit = 0
timeout_secs = 20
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
- `status: "done"` / `"closed"` still rejects non-empty `open_goals` and re-runs every `ensures` command.
- `status: "blocked"` / `"deferred"` lets honest escalations exit cleanly.

</details>

<details>
<summary>CLI commands</summary>

```sh
open-rattle init [--mode lite|full|strict] [--force]
open-rattle contract init [--issue ID] [--force]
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
| `OPEN_RATTLE_DEFAULT_MODE` | Default mode (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Regex filtering which subagent types receive hook injection. |
| `OPEN_RATTLE_GUARD` | Set to `0` to disable `PreToolUse` / `BeforeTool` checks. |
| `OPEN_RATTLE_ENSURES` | Set to `0` to disable `Stop` / `AfterAgent` `ensures` checks. |
| `OPEN_RATTLE_BYPASS` | Set to `1` for an explicit one-shot bypass. |
| `OPEN_RATTLE_STATE_DIR` | Override session mode and circuit-breaker state directory. |
| `OPEN_RATTLE_QUIET_STARTUP` | Silence startup notices. |
| `OPEN_RATTLE_HIDE_STATUS` | Hide the optional `[RATTLE:*]` Claude Code statusline badge (`hooks/rattle-statusline.{sh,ps1}`). |

</details>

---

**Docs:** [Install Guide](./INSTALL.md) · [Evals & Proof](./evals/README.md) · [Agent Portability](./docs/agent-portability.md) · [Examples](./examples/README.md) · [Threat Model](./docs/threat-model.md) · [Changelog](./CHANGELOG.md) · [Contributing](./.github/CONTRIBUTING.md) · [Security](./.github/SECURITY.md)

**License:** Apache-2.0 — see [LICENSE](./LICENSE) and [Code of Conduct](./.github/CODE_OF_CONDUCT.md).
<sub>Inspired by <a href="https://github.com/anthropics/rattle">Anthropic's Rattle</a>. Independent open-source project; not affiliated with, sponsored by, or endorsed by Anthropic.</sub>
