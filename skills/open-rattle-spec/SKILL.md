---
name: open-rattle-spec
description: Read target code first and draft a compact Rattle-style contract (requires, ensures, invariants, effects & trust boundary, axioms, and open goals mapped to checks) before implementation. Read-only.
argument-hint: "[target files, function, or task description]"
---

# /open-rattle-spec — Draft Contract Before Implementation

Draft a compact, checkable contract for `$ARGUMENTS` (or the current task if omitted) **before** writing any implementation code.

> **Read-only:** Do NOT edit, create, or delete files. Inspect existing code, tests, types, and contracts first.

## Steps

1. **Read the target first.** Inspect the relevant source files, callers, existing tests, types, `.rattle/contract.json`, `rattle.toml`, and `.rattle/baseline.json` (if present). Ground every clause in real names, types, and boundaries — do not guess.
2. **State the contract concisely** using the template below. Keep every clause falsifiable and testable; avoid vague claims like "works correctly" or "handles errors gracefully".
3. **Isolate the small trusted core.** Separate pure, deterministic decision logic from I/O, parsing, network, auth, money, subprocess, or external state mutation. Call out where untrusted input should be validated once at the boundary, and note termination bounds for any loop, recursion, or retry.
4. **Map every goal to a concrete check.** Every `ensures` clause and `invariant` creates an open goal paired with an executable command, test case, or type/assertion check. Note whether `immutable_tests`, `immutable_paths`, `allow_skipped`, or `open-rattle baseline` apply.
5. **Surface external assumptions.** Put anything outside your checks (external APIs, OS/filesystem semantics, runtime, clock, third-party dependencies, user-supplied config) under `Axioms:`.
6. **Enforce caller opacity.** Check that callers can use the target safely from the contract alone without reading internal body details.

## Output Format

```text
## Contract Spec: <target>

### requires (preconditions & input boundaries)
- <caller precondition / valid domain / auth or state requirement>

### ensures (postconditions: old -> new)
- <observable exit guarantee or state transition using old -> new>

### invariants (properties that must stay true)
- <type, loop, data, or security invariant across the change>

### effects & trust boundary (small trusted core)
- Pure core: <functions/modules with no side effects>
- Boundary / TCB: <I/O, parsing, auth, DB, subprocess, external API adapters>
- Side effects: <reads, writes, network, state mutations, or "none">

### axioms (unverified external assumptions)
- <external guarantee assumed outside checks + brief risk note>

### open goals -> concrete checks
1. [ ] <goal from ensures/invariant> -> `<test/typecheck/command>`
2. [ ] <boundary or edge-case goal> -> `<test/typecheck/command>`
```

Keep the spec tight enough that a caller can reason from it without reading the implementation body.

## Verdict

End with the 3-line verdict:

```text
Verified: <files inspected and read-only checks executed (e.g., types/tests read)>
Open goals: <drafted contract goals not yet implemented/verified>
Axioms: <external assumptions listed in the spec>
```
