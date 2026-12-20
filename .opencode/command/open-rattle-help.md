---
description: Show the open-rattle v0.2.0 quick reference (modes, 6 commands, contracts, hooks, env vars).
---

Display the crisp open-rattle v0.2.0 (`@jjongguet/open-rattle`, Apache-2.0) quick reference.

Arguments: $ARGUMENTS

Cover accurately and concisely:
1. Modes (4): `lite`, `full` (default), `strict`, `off` — plus `/open-rattle default <mode>`.
2. Commands (6):
   - `/open-rattle [lite|full|strict|off|default <mode>]`
   - `/open-rattle-spec [target]`
   - `/open-rattle-verify [target]`
   - `/open-rattle-audit [target]`
   - `/open-rattle-axioms [target]`
   - `/open-rattle-help`
3. Executable contracts (opt-in):
   - `.rattle/contract.json` (`issue`, `status`, `checks`, `ensures`; `done`/`closed` still re-run `ensures`; `blocked`/`deferred` exempt when escalated).
   - `rattle.toml` (`mode`, `[circuit_breaker]`, `[[ensures]]`).
4. Deterministic hooks:
   - `PreToolUse` anti-cheating guard (skips, bare suppressions, contract weakening; warns in `full`, hard-blocks in `strict`).
   - `Stop` ensures verifier (checks contract status/checks and re-runs declared `ensures` within circuit-breaker budget).
5. Environment variables:
   - `OPEN_RATTLE_DEFAULT_MODE`
   - `OPEN_RATTLE_SUBAGENT_MATCHER`
   - `OPEN_RATTLE_GUARD`
   - `OPEN_RATTLE_ENSURES`
   - `OPEN_RATTLE_BYPASS`
   - `OPEN_RATTLE_STATE_DIR`
6. 3-line Verdict format: `Verified:`, `Open goals:`, `Axioms:`.
Repo: https://github.com/jjongguet/open-rattle
