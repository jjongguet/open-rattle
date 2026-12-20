---
description: Inventory open goals, run real verification commands without cheating, close proven goals, and emit the 3-line Verdict.
---

Run the open-rattle open-goal verification loop.

Target: $ARGUMENTS

Rules (never violate):
- Never weaken `ensures`, loosen test assertions, silently tighten `requires`, or add skips/suppressions/cheating mocks (`.skip`, `.only`, `xit`, `xdescribe`, `xtest`, `test.fixme`, `#[ignore]`, `@pytest.mark.skip`, `pytest.skip(`, `@pytest.mark.skipif(True`, `@pytest.mark.xfail`, `@unittest.skip`, `self.skipTest(`, `t.Skip`, `t.SkipNow`, `t.Skipf`, `@ts-ignore`, `@ts-nocheck`, bare `# type: ignore`, bare `# noqa`, bare `eslint-disable`, `#[allow(warnings)]`). (Automated mock detection is prompt/review-level except explicit relative `jest.mock`/`vi.mock`/`mock.module` checks — inspect mocks directly.)
- Close a goal only when a real verification command ran and passed in this session with `0` unexpected `skipped`/`todo` (even on exit `0`, unless `allow_skipped = true`).
- Leave failing, unverified, or blocked goals explicitly open with the exact reason.

Steps:
1. Inventory open goals from the specified target / current diff, `.rattle/contract.json` (`status`, `checks`, `open_goals`, `ensures`), `rattle.toml` (`[[ensures]]`, `mode`, `immutable_tests`, `immutable_paths`, `allow_skipped`, `[circuit_breaker]`), and `.rattle/baseline.json`.
2. Run real verification commands (tests, typecheck, linter, CLI smoke checks, `open-rattle check`, `open-rattle audit`, or declared `ensures` commands). Record exact commands, exit codes, and pass/fail/skipped counts.
3. Confirm no assertions were weakened, no `immutable_tests`/`immutable_paths` were altered unexpectedly, no errors swallowed, and no skips/suppressions/cheating mocks were introduced.
4. Report each goal as `[x]` (verified with command/result) or `[ ]` (still open/failing/blocked with reason).
5. End with the 3-line Verdict (`Verified:`, `Open goals:`, `Axioms:`).
