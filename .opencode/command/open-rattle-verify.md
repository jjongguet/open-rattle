---
description: Inventory open goals, run real verification commands without cheating, close proven goals, and emit the 3-line Verdict.
---

Run the open-rattle open-goal verification loop.

Target: $ARGUMENTS

Rules (never violate):
- Never weaken `ensures`, loosen test assertions, silently tighten `requires`, or add skips/suppressions/cheating mocks (`.skip`, `.only`, `xit`, `xtest`, `#[ignore]`, `@pytest.mark.skip`, `@unittest.skip`, `t.Skip`, `@ts-ignore`, `@ts-nocheck`, bare `# type: ignore`, bare `eslint-disable`, `#[allow(warnings)]`).
- Close a goal only when a real verification command ran and passed in this session.
- Leave failing, unverified, or blocked goals explicitly open with the exact reason.

Steps:
1. Inventory open goals from the specified target / current diff, `.rattle/contract.json` (`status`, `checks`, `ensures`), and `rattle.toml` (`[[ensures]]`, `mode`, `[circuit_breaker]`).
2. Run real verification commands (tests, typecheck, linter, CLI smoke checks, `npx @jjongguet/open-rattle check`, or declared `ensures` commands). Record exact commands and results.
3. Confirm no assertions were weakened, no errors swallowed, and no skips/suppressions/cheating mocks were introduced.
4. Report each goal as `[x]` (verified with command/result) or `[ ]` (still open/failing/blocked with reason).
5. End with the 3-line Verdict (`Verified:`, `Open goals:`, `Axioms:`).
