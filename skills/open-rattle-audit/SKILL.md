---
name: open-rattle-audit
description: Adversarial read-only Rattle audit of a diff, branch, PR, or repo hunting for weakened ensures, tightened requires, test skips/suppressions, cheating mocks, misleading contracts, oversized TCB, swallowed errors, and hidden axioms.
argument-hint: "[diff|branch|PR|path — default: uncommitted changes or last commit]"
---

# /open-rattle-audit — Adversarial Read-Only Contract Audit

Perform an adversarial, **READ-ONLY** audit of `$ARGUMENTS`. If no target is given, audit uncommitted changes (`git diff` + staged diff), or the last commit (`git show HEAD`) if the working tree is clean.

> **Read-only:** Do NOT edit, create, delete, or format any files. Only inspect code, diffs, git history, and run read-only inspection commands.

## What to Hunt For

Inspect every changed line (and surrounding caller/test context) specifically for:

1. **Weakened `ensures` / loosened test assertions:** relaxed equality (`toEqual` -> `toBeDefined`, exact match -> substring), removed assertions, widened tolerances, deleted boundary tests, or updated snapshots masking regressions.
2. **Silently tightened `requires`:** new early returns, guards, or narrower input checks that dodge valid edge cases instead of handling them.
3. **Skips, suppressions, and cheating mocks:** newly added `.skip`, `.only`, `xit`, `xdescribe`, `xtest`, `test.fixme`, `#[ignore]`, `@pytest.mark.skip`, `@pytest.mark.skipif(True`, `@pytest.mark.xfail`, `pytest.skip(`, `@unittest.skip`, `self.skipTest(`, `t.Skip`, `t.SkipNow`, `t.Skipf`, `@ts-ignore`, `@ts-nocheck`, bare `# type: ignore`, bare `# noqa`, bare `eslint-disable`, `#[allow(warnings)]`, or mocks replacing the logic actually under test. (Automated mock detection is prompt/review-level except explicit relative `jest.mock`/`vi.mock`/`mock.module` checks — inspect mocks manually too.)
4. **Misleading or vacuous contracts:** tautologies (`expect(true).toBe(true)`), `||` assertions that always succeed (`expect(result || true).toBeTruthy()`), tests asserting on mocked outputs, comments/docstrings promising guarantees the code does not enforce, or `contract.json` marking `done` over failing/missing checks or non-empty `open_goals`.
5. **Test-immutability & baseline regressions:** edits or deletions under `immutable_tests` / `immutable_paths`, deleted test files, unexpected `skipped > 0` / `todo > 0` test counts (unless `allow_skipped = true`), or drops relative to `.rattle/baseline.json` (`open-rattle baseline`).
6. **Oversized or unisolated TCB / trust boundary:** business logic tangled with I/O, network, DB, filesystem, subprocess, auth, money, or FFI; unvalidated untrusted data leaking deep into core logic; duplicated ad-hoc validation instead of one boundary gate; missing termination bounds on loops/retries.
7. **Swallowed errors:** empty `catch {}`, `except: pass`, ignored return codes, fallback defaults hiding failures, or broad catches converting bugs into silent success.
8. **Hidden axioms:** undocumented reliance on external APIs, clock/timezone, ordering, network reachability, filesystem permissions, env vars, third-party package behavior, or concurrency assumptions.

Tip: run `open-rattle audit` (or `node cli/open-rattle.js audit`) for deterministic diff scanning of cheats, deleted test files, `immutable_tests` / `immutable_paths`, and contract tampering.

## Rattle Rationalization Table

| Author/Agent Excuse | Audit Reality |
| --- | --- |
| "It's just a temporary `.skip` / `xfail`." | Report as Must fix: temporary skips silently become permanent blind spots. |
| "We narrowed the input check to avoid flaky inputs." | Report as silently tightened `requires` unless the spec changed. |
| "The mock verifies the contract." | Report if the mock replaces the unit under test rather than an external boundary. |
| "No contract file means no open goals." | Derive implicit invariants from the diff, tests, and public API signature. |

## Rules

- Cite exact `file:lines` for every finding.
- Show a concrete failing case or exploit scenario — no vague style complaints.
- Propose the minimal root-cause fix (never suggest adding a skip or loosening a test).
- If a category has no issues, note it briefly and move on rather than inventing findings.
- Do not modify any file.

## Output Format

```text
## Rattle Audit: <target>

### Must fix
- **`path/to/file:12-24`** — <category>: <what is wrong>
  - Concrete case: <input/state that breaks the claimed contract>
  - Minimal fix: <smallest root-cause fix>

### Should fix
- ...

### Nice to have
- ...

Verdict: <PASS | PASS WITH NOTES | FAIL> — <1-line summary>
Verified: <diff/files inspected and read-only checks executed>
Open goals: <unverified behavior or checks not run in this read-only audit — "none" only when zero remain>
Axioms: <external assumptions surfaced or still unverified>
```
