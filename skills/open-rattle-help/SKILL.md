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

- **`.rattle/contract.json`** — per-task contract (`issue`, `status`, `checks`, `ensures`).
  - `status: "open"` blocks stop and reports unmet `checks`.
  - `status: "done"` / `"closed"` still re-runs every `ensures` command (self-reports never bypass checks).
  - `status: "blocked"` / `"deferred"` exempts immediately when honestly escalated.
- **`rattle.toml`** — repo-level config (`mode`, `[circuit_breaker]` with `max_consecutive_blocks` and `total_ensures_budget_secs`, and `[[ensures]]` entries with `name`, `cmd`, `expect_exit`, `timeout_secs`).

## Deterministic Hooks

- **`PreToolUse` anti-cheating guard** — inspects edits/tool calls for newly introduced test skips (`.skip`, `.only`, `#[ignore]`, `@pytest.mark.skip`, etc.), bare suppressions (`@ts-ignore`, `@ts-nocheck`, bare `# type: ignore`, bare `eslint-disable`), and contract weakening. Warns in `full`; hard-blocks in `strict`.
- **`Stop` ensures verifier** — checks `.rattle/contract.json` status/checks and re-runs declared `ensures` commands from `.rattle/contract.json` and `rattle.toml` within the circuit-breaker budget before allowing a stop.

## Environment Variables

| Variable | Purpose |
| --- | --- |
| `OPEN_RATTLE_DEFAULT_MODE` | Default mode when no session override is set (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Pattern controlling which subagent types receive open-rattle hook enforcement. |
| `OPEN_RATTLE_GUARD` | Enable/disable the `PreToolUse` anti-cheating guard (`1`/`0` or `on`/`off`). |
| `OPEN_RATTLE_ENSURES` | Enable/disable the `Stop` hook `ensures` verifier (`1`/`0` or `on`/`off`). |
| `OPEN_RATTLE_BYPASS` | Explicit emergency bypass for deterministic hooks (prefer fixing or escalating honestly). |
| `OPEN_RATTLE_STATE_DIR` | Override directory used to store session mode and circuit-breaker state. |

## 3-Line Verdict Format

```text
Verified: <commands actually executed and results>
Open goals: <anything unverified or blocked, and why — "none" only when zero remain>
Axioms: <external assumptions trusted outside checks>
```
