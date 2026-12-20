---
description: Switch or inspect open-rattle mode (lite | full | strict | off | status | default <mode>).
---

Manage open-rattle contract-first verification mode for this session.

Arguments: $ARGUMENTS

Interpret the argument as:
- `lite` — lightweight contracts for risky changes; warn on any contract-integrity finding in `.rattle/contract.json` (not just `false` checks).
- `full` — default contract-first mode: `requires`/`ensures`/`invariant` before non-trivial edits, small trusted core, warn on best-effort `PreToolUse` anti-cheat findings, re-run declared `ensures` + test-truth + `immutable_tests` checks on `Stop`.
- `strict` — maximum enforcement: explicit contracts on every changed boundary, hard-block newly added skips/suppressions/contract weakening in `PreToolUse`, enforce declared `ensures` + test-truth + `immutable_tests` on `Stop` until green or circuit breaker trips.
- `off` — disable open-rattle instructions and deterministic hooks for this session.
- `status` — report the active mode, contract files, and hook settings without changing mode.
- `default <mode>` — persist the default mode (`lite`, `full`, `strict`, or `off`) for future sessions.
- Empty argument — turn open-rattle on (if currently `off`) or report the active mode and hook settings.

Apply the mode change using the active host's open-rattle mode mechanism (or state file under `OPEN_RATTLE_STATE_DIR` if applicable), confirm the active mode clearly, and do not modify repository source code.

End with:
Verified: <mode state checked or updated>
Open goals: none (or explain if persistence/state could not be updated)
Axioms: <host hook/state mechanism assumptions>
