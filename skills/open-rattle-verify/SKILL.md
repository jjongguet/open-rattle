---
name: open-rattle-verify
description: Inventory open goals from the current change, .rattle/contract.json, or rattle.toml, run real verification commands without weakening contracts or adding skips, close proven goals, and emit the 3-line Verdict.
argument-hint: "[target files, checks, or contract path]"
---

# /open-rattle-verify — Close Open Goals with Real Checks

Run the open-goal verification loop for `$ARGUMENTS` (or the current uncommitted/recent change if omitted).

## Rules (never violate)

- **No cheating to green:** never weaken an `ensures` clause, loosen a test assertion, silently tighten a `requires` clause, or add `.skip`, `.only`, `xit`, `xdescribe`, `xtest`, `test.fixme`, `#[ignore]`, `@pytest.mark.skip`, `pytest.skip(`, `@pytest.mark.skipif(True`, `@pytest.mark.xfail`, `@unittest.skip`, `self.skipTest(`, `t.Skip`, `t.SkipNow`, `t.Skipf`, `@ts-ignore`, `@ts-nocheck`, bare `# type: ignore`, bare `# noqa`, bare `eslint-disable`, `#[allow(warnings)]`, or cheating mocks. (Automated mock detection is prompt/review-level except explicit relative `jest.mock`/`vi.mock`/`mock.module` checks — inspect mocks directly.)
- **No self-reported passes:** a goal closes **only** when a real command or assertion executes and passes in this session.
- **No hidden gaps:** if a check fails, fix the root cause (only when asked/authorized to fix) or leave the goal explicitly open with the exact failure reason. If a check cannot run (missing credentials, hardware, external service), keep it in `Open goals:`.
- **No vacuous checks:** flag tautologies, `|| true` assertions, swallowed errors, or checks that can pass while the claimed behavior is broken.
- **Respect runtime truth & immutability:** verify test-runner output shows `0` unexpected `skipped` / `todo` (even on exit `0`, unless `allow_skipped = true`), check `.rattle/baseline.json` regressions (`open-rattle baseline`), and honor `immutable_tests` / `immutable_paths`.

## Rattle Rationalization Table

| Excuse | Reality |
| --- | --- |
| "It passed before compaction / earlier in the thread." | Re-run the check now; stale results do not close open goals. |
| "Skip the failing test and ship the rest." | Skipped tests leave the goal open and violate the anti-cheating invariant. |
| "Mark `status: done` with `open_goals` still listed." | Non-empty `open_goals` must be closed by real verification or escalated as `blocked`/`deferred`. |
| "Loosen the assertion to match the new output." | Only an explicit spec change authorizes changing `ensures`. |

## Steps

1. **Inventory open goals** from:
   - The current diff / changed files (`git status`, `git diff`, or specified `$ARGUMENTS`).
   - Any active `.rattle/contract.json` (`status`, `checks`, `open_goals`, `ensures`).
   - Any repo-level `rattle.toml` (`[[ensures]]`, `mode`, `immutable_tests`, `immutable_paths`, `allow_skipped`, `[circuit_breaker]`) and `.rattle/baseline.json`.
   - Any explicit `requires` / `ensures` / `invariant` clauses in the task or PR.
2. **Run real verification commands** (test suite, typecheck, linter, CLI smoke check, `open-rattle check`, `open-rattle audit`, or declared `ensures` commands). Record exact command lines, exit codes, and pass/fail/skipped counts.
3. **Audit the result honestly:**
   - Confirm each closed goal actually exercised the behavior under change (not skipped, mocked away, or silently passing).
   - Check that no test assertions were weakened, no `immutable_tests` / `immutable_paths` were altered unexpectedly, and no suppressions were introduced to get green.
   - If a declared `.rattle/contract.json` check is `false`, `skipped > 0` (without `allow_skipped = true`), or an `ensures` command failed, do **not** mark it done.
4. **Update goal status** clearly:
   - Mark verified goals `[x]` with the exact command/result that proved them.
   - Leave unverified, failing, or blocked goals `[ ]` with the reason and next action.

## Output Format

```text
## Verification Summary: <target>

### Open goals inventory
- [x] <goal> — `<command>` -> <exit code / summary>
- [ ] <goal> — <why still open / failing / blocked>

### Anti-cheating check
- Contract weakening / loosened assertions: <none | details>
- Skips / suppressions / cheating mocks: <none | details>

Verified: <commands actually executed and their results>
Open goals: <remaining unverified or blocked goals and why — "none" only when zero remain>
Axioms: <external assumptions trusted outside executed checks>
```
