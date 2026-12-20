---
description: "Read-only: draft a compact Rattle contract (requires, ensures, invariants, trust boundary, axioms, open goals) before coding."
---

Read the target code first and draft a compact, checkable contract before implementation.

Target: $ARGUMENTS

READ-ONLY: Do NOT edit, create, or delete any files.

Steps:
1. Read the relevant source files, callers, existing tests, types, `.rattle/contract.json`, `rattle.toml`, and `.rattle/baseline.json` (if present). Ground every clause in real code.
2. Output a tight contract covering:
   - `requires`: caller preconditions and input boundaries.
   - `ensures`: postconditions and state transitions (`old -> new`).
   - `invariants`: type, loop, data, or security properties that must stay true.
   - `effects & trust boundary`: pure core vs side-effecting boundary/TCB (I/O, parsing, auth, DB, subprocess, external APIs).
   - `axioms`: external assumptions outside checks, with brief risk notes.
   - `open goals`: numbered list mapping each `ensures`/invariant/edge case to a concrete executable check (note if `immutable_tests`, `immutable_paths`, `allow_skipped`, or `open-rattle baseline` apply).
3. End with the 3-line Verdict (`Verified:`, `Open goals:`, `Axioms:`).
