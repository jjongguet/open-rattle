---
name: open-rattle-verify
description: Inventory open goals from the current change, .rattle/contract.json, or rattle.toml, run real verification commands without weakening contracts or adding skips, close proven goals, and emit the 3-line Verdict.
argument-hint: "[target files, checks, or contract path]"
---

# /open-rattle-verify — Close Open Goals with Real Checks

Run the open-goal verification loop for `$ARGUMENTS` (or the current uncommitted/recent change if omitted).

## Rules (never violate)

- **No cheating to green:** never weaken an `ensures` clause, loosen a test assertion, silently tighten a `requires` clause, or add `.skip`, `.only`, `xit`, `xtest`, `#[ignore]`, `@pytest.mark.skip`, `@pytest.mark.xfail`, `pytest.skip(`, `test.fixme(`, `@unittest.skip`, `t.Skip`, `t.SkipNow`, `@ts-ignore`, `@ts-nocheck`, bare `# type: ignore`, bare `# noqa`, bare `eslint-disable`, `#[allow(warnings)]`, or cheating mocks.
- **No self-reported passes:** a goal closes **only** when a real command or assertion executes and passes in this session.
- **No hidden gaps:** if a check fails, fix the root cause (only when asked/authorized to fix) or leave the goal explicitly open with the exact failure reason. If a check cannot run (missing credentials, hardware, external service), keep it in `Open goals:`.
- **No vacuous checks:** flag tautologies, `|| true` assertions, swallowed errors, or checks that can pass while the claimed behavior is broken.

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
   - Any repo-level `rattle.toml` (`[[ensures]]`, `mode`, `[circuit_breaker]`).
   - Any explicit `requires` / `ensures` / `invariant` clauses in the task or PR.
2. **Run real verification commands** (test suite, typecheck, linter, CLI smoke check, `open-rattle check`, `open-rattle audit`, or declared `ensures` commands). Record exact command lines and exit codes / pass-fail counts.
3. **Audit the result honestly:**
   - Confirm each closed goal actually exercised the behavior under change (not skipped, mocked away, or silently passing).
   - Check that no test assertions were weakened or suppressions introduced to get green.
   - If a declared `.rattle/contract.json` check is `false` or an `ensures` command failed, do **not** mark it done.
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
