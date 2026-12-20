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
3. Newly added `.skip`, `.only`, `xit`, `xdescribe`, `xtest`, `test.fixme`, `#[ignore]`, `@pytest.mark.skip`, `@pytest.mark.skipif(True`, `@pytest.mark.xfail`, `pytest.skip(`, `@unittest.skip`, `self.skipTest(`, `t.Skip`, `t.SkipNow`, `t.Skipf`, `@ts-ignore`, `@ts-nocheck`, bare `# type: ignore`, bare `# noqa`, bare `eslint-disable`, `#[allow(warnings)]`, or cheating mocks replacing the unit under test. (Automated mock detection is prompt/review-level except explicit relative `jest.mock`/`vi.mock`/`mock.module` checks — inspect mocks manually too.)
4. Misleading or vacuous contracts (tautologies, `||` always-true assertions, mocked-output assertions, `contract.json` claiming `done` over failing/missing checks or non-empty `open_goals`).
5. Test-immutability & baseline regressions (edits/deletions under `immutable_tests`/`immutable_paths`, deleted test files, unexpected `skipped > 0`/`todo > 0` without `allow_skipped = true`, or drops vs `.rattle/baseline.json`).
6. Oversized or unisolated TCB / trust boundary (core logic mixed with I/O, network, DB, filesystem, subprocess, auth, money, FFI; unvalidated inputs leaking deep into core).
7. Swallowed errors (empty catches, ignored exit codes, silent fallback defaults hiding bugs).
8. Hidden axioms (undocumented API, clock, ordering, network, env, filesystem, dependency, or concurrency assumptions).

Tip: run `open-rattle audit` (or `node cli/open-rattle.js audit`) for deterministic diff scanning of cheats, deleted test files, `immutable_tests`/`immutable_paths`, and contract tampering.

Group findings by `Must fix`, `Should fix`, and `Nice to have`. For each finding include `file:lines`, a concrete failing case, and the minimal root-cause fix.

End with:
Verdict: <PASS | PASS WITH NOTES | FAIL> — <1-line summary>
Verified: <diff/files inspected and read-only checks executed>
Open goals: <unverified behavior or checks not run>
Axioms: <external assumptions surfaced or still unverified>
