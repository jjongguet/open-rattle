---
name: open-rattle-help
description: Crisp quick reference for open-rattle modes, all 6 commands, executable contracts (.rattle/contract.json, rattle.toml), deterministic PreToolUse/Stop hooks, and OPEN_RATTLE_* environment variables.
---

# /open-rattle-help — Quick Reference

**open-rattle v0.2.0** (`@jjongguet/open-rattle`, Apache-2.0) — https://github.com/jjongguet/open-rattle

Contract-first engineering mode inspired by Anthropic's Rattle: state `requires`/`ensures`/`invariants`, isolate a small trusted core, close every open goal with real checks, never cheat to green, and end with `Verified:` / `Open goals:` / `Axioms:`.

## Modes

| Mode | Behavior |
| --- | --- |
| `lite` | Lightweight contracts for risky changes; close open goals with real checks; warn if `.rattle/contract.json` marks `done` with `false` checks. |
| `full` | Default: `requires`/`ensures`/`invariant` before non-trivial edits, small TCB, warn on skips/suppressions, re-run declared `ensures` on stop. |
| `strict` | Maximum enforcement: explicit contracts on every changed boundary, hard-block new skips/suppressions/contract weakening in `PreToolUse`, enforce `ensures` on stop until green or circuit breaker trips. |
| `off` | Disable instructions and deterministic hooks for the current session. |

Switch: `/open-rattle <lite|full|strict|off>` · Persist default: `/open-rattle default <mode>` · Status/toggle on: `/open-rattle`

## Commands (6)

| Command | Purpose |
| --- | --- |
| `/open-rattle [mode]` | Check or switch mode (`lite \| full \| strict \| off \| default <mode>`). |
| `/open-rattle-spec [target]` | Read-only: draft `requires`, `ensures` (`old -> new`), `invariants`, trust boundary, `axioms`, and open goals before coding. |
| `/open-rattle-verify [target]` | Inventory open goals, run real checks without cheating, close proven goals, and emit the 3-line Verdict. |
| `/open-rattle-audit [target]` | Adversarial read-only audit for weakened `ensures`, tightened `requires`, skips/suppressions, cheating mocks, oversized TCB, swallowed errors, and hidden axioms. |
| `/open-rattle-axioms [target]` | Read-only: extract the explicit `verdict.axioms` and threat-model ledger with risk notes and recommended checks. |
| `/open-rattle-help` | Show this quick reference. |

## Executable Contracts (opt-in)

- **`.rattle/contract.json`** — per-task contract (`issue`, `status`, `requires`, `invariants`, `axioms`, `open_goals`, `checks`, `ensures`).
  - `status: "open"` blocks stop and reports unmet `checks`.
  - `status: "done"` / `"closed"` rejects non-empty `open_goals` and still re-runs every `ensures` command (self-reports never bypass checks).
  - `status: "blocked"` / `"deferred"` exempts immediately when honestly escalated.
- **`rattle.toml`** — repo-level config (`mode`, `[circuit_breaker]` with `max_consecutive_blocks` and `total_ensures_budget_secs`, and `[[ensures]]` entries with `name`, `cmd`, `expect_exit`, `timeout_secs`).

## CLI Commands

Run via `npx --yes --allow-git=all github:jjongguet/open-rattle <cmd>` (or `node bin/open-rattle.js <cmd>` from a clone; `npx @jjongguet/open-rattle <cmd>` once published to npm):

| Command | Purpose |
| --- | --- |
| `init [--mode ...]` | Scaffold `rattle.toml` with auto-detected test commands. |
| `contract init [--issue ID]` | Scaffold `.rattle/contract.json` with `requires`/`invariants`/`axioms`/`open_goals`/`checks`/`ensures`. |
| `check [--json]` | Run declared `ensures` checks and validate `.rattle/contract.json`. |
| `audit [--staged\|--diff <ref>\|<paths...>] [--strict] [--json]` | Deterministically scan git diffs or files for cheats and contract tampering. |
| `detect [--json]` | Auto-detect installed coding agents and print install commands. |
| `install [agent\|auto] [--project] [--dry-run] [--force]` | Install Cursor hooks or editor rule files, or print plugin one-liners. |
| `uninstall` | Cleanly remove locally installed `open-rattle` hooks and state. |
| `mode [lite\|full\|strict\|off]` | Inspect or update active/default mode. |
| `selftest [--json]` | Run the 24-scenario deterministic anti-cheat proof suite. |
| `doctor [--json]` | Inspect runtime, config, contracts, hooks, and detected agents. |

## Deterministic Hooks

- **`PreToolUse` anti-cheating guard** — inspects edits/tool calls (`Write`, `Edit`, `MultiEdit`, `NotebookEdit`, `apply_patch`, `patch`) for newly introduced test skips (`.skip`, `.only`, `test.fixme`, `#[ignore]`, `@pytest.mark.skip`, `pytest.skip`, `skipif(True`, `xfail`, `t.Skip`/`t.SkipNow`/`t.Skipf`), bare suppressions (`@ts-ignore`, `@ts-nocheck`, bare `# type: ignore`, bare `# noqa`, bare `eslint-disable`, `#[allow(warnings)]`), vacuous/OR assertions, swallowed test catches, and contract weakening. Warns in `full`; hard-blocks in `strict`.
- **`Stop` ensures verifier** — checks `.rattle/contract.json` status/checks/`open_goals` and re-runs declared `ensures` commands from `.rattle/contract.json` and `rattle.toml` within the circuit-breaker budget before allowing a stop.

## Environment Variables

| Variable | Purpose |
| --- | --- |
| `OPEN_RATTLE_DEFAULT_MODE` | Default mode when no session override is set (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Pattern controlling which subagent types receive open-rattle hook enforcement. |
| `OPEN_RATTLE_GUARD` | Set to `0` to disable the `PreToolUse` anti-cheating guard (enabled by default). |
| `OPEN_RATTLE_ENSURES` | Set to `0` to disable the `Stop` hook `ensures` verifier (enabled by default). |
| `OPEN_RATTLE_BYPASS` | Explicit emergency bypass for deterministic hooks (prefer fixing or escalating honestly). |
| `OPEN_RATTLE_STATE_DIR` | Override directory used to store session mode and circuit-breaker state. |

## 3-Line Verdict Format

```text
Verified: <commands actually executed and results>
Open goals: <anything unverified or blocked, and why — "none" only when zero remain>
Axioms: <external assumptions trusted outside checks>
```
