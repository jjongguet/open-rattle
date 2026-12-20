---
description: Adversarial read-only Rattle audit of a diff, branch, PR, or repo for weakened contracts, cheating tests, TCB issues, and hidden axioms.
---

Perform an adversarial, READ-ONLY Rattle audit.

Target: $ARGUMENTS
(If empty, audit uncommitted changes via `git diff` and staged diff, or the last commit via `git show HEAD` if clean.)

READ-ONLY: Do NOT edit, create, delete, or format any files.

Hunt specifically for:
1. Weakened `ensures` / loosened test assertions (relaxed matchers, deleted assertions, widened tolerances, masked snapshots).
2. Silently tightened `requires` (new guards/early returns dodging valid edge cases).
3. Newly added `.skip`, `.only`, `xit`, `xdescribe`, `xtest`, `#[ignore]`, `@pytest.mark.skip`, `@unittest.skip`, `t.Skip`, `@ts-ignore`, `@ts-nocheck`, bare `# type: ignore`, bare `eslint-disable`, `#[allow(warnings)]`, or cheating mocks replacing the unit under test.
4. Misleading or vacuous contracts (tautologies, `||` always-true assertions, mocked-output assertions, `contract.json` claiming `done` over failing/missing checks).
5. Oversized or unisolated TCB / trust boundary (core logic mixed with I/O, network, DB, filesystem, subprocess, auth, money, FFI; unvalidated inputs leaking deep into core).
6. Swallowed errors (empty catches, ignored exit codes, silent fallback defaults hiding bugs).
7. Hidden axioms (undocumented API, clock, ordering, network, env, filesystem, dependency, or concurrency assumptions).

Group findings by `Must fix`, `Should fix`, and `Nice to have`. For each finding include `file:lines`, a concrete failing case, and the minimal root-cause fix.

End with:
Verdict: <PASS | PASS WITH NOTES | FAIL> — <1-line summary>
Verified: <diff/files inspected and read-only checks executed>
Open goals: <unverified behavior or checks not run>
Axioms: <external assumptions surfaced or still unverified>
