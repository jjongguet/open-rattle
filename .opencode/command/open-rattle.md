---
description: Switch or inspect open-rattle mode (lite | full | strict | off | default <mode>).
---

Manage open-rattle contract-first engineering mode for this session.

Arguments: $ARGUMENTS

Interpret the argument as:
- `lite` — lightweight contracts for risky changes; warn only when `.rattle/contract.json` marks `done` with `false` checks.
- `full` — default contract-first mode: `requires`/`ensures`/`invariant` before non-trivial edits, small trusted core, warn on skips/suppressions, re-run declared `ensures` on stop.
- `strict` — maximum enforcement: explicit contracts on every changed boundary, hard-block newly added skips/suppressions/contract weakening in `PreToolUse`, enforce declared `ensures` on stop until green or circuit breaker trips.
- `off` — disable open-rattle instructions and deterministic hooks for this session.
- `default <mode>` — persist the default mode (`lite`, `full`, `strict`, or `off`) for future sessions.
- Empty argument — turn open-rattle on (if currently `off`) or report the active mode and hook settings.

Apply the mode change using the active host's open-rattle mode mechanism (or state file under `OPEN_RATTLE_STATE_DIR` if applicable), confirm the active mode clearly, and do not modify repository source code.

End with:
Verified: <mode state checked or updated>
Open goals: none (or explain if persistence/state could not be updated)
Axioms: <host hook/state mechanism assumptions>
