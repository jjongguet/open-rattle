# Worked Examples

Each example shows a realistic failure mode where an agent tries to dodge a failing check, how `open-rattle` responds (`full` warns by default; `strict` hard-blocks), and the contract-first fix with a 3-line Verdict.

| Example | Language | Cheating Attempt | Contract Fix |
| --- | --- | --- | --- |
| [`ts-ledger-transfer.md`](ts-ledger-transfer.md) | TypeScript | `.skip()` on overflow test | Checked integer bounds + pure transfer core |
| [`py-auth-guard.md`](py-auth-guard.md) | Python | `except Exception: pass` & bare `# noqa` | Explicit boundary validation + typed claims |
| [`rust-parser-bounds.md`](rust-parser-bounds.md) | Rust | `#[ignore]` & weakened bounds check | `checked_add` + loop termination bound |
| [`go-rate-limiter.md`](go-rate-limiter.md) | Go | `t.SkipNow()` / `t.Skip()` on burst test | Pure refill math + explicit `clock` axiom |

## Run Locally

Verify the built-in 40-scenario guard, test-truth, and `Stop`-gate suite (or run `node cli/open-rattle.js selftest` from a clone):

```bash
open-rattle selftest
```

Audit the current repository for skips, suppressions, deleted tests, or contract gaps:

```bash
open-rattle audit
```

See [`docs/threat-model.md`](../docs/threat-model.md) for the trusted computing base (TCB) and guarantee boundaries.
