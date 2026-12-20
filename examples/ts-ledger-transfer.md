# TypeScript: Balance Transfer Overflow

## Before (Agent Tries to Dodge a Failing Test)

An overflow test fails because `amount` pushes the recipient balance past `Number.MAX_SAFE_INTEGER`. Instead of fixing the arithmetic, the agent skips the test:

```ts
// ledger.test.ts
it.skip('rejects transfer overflowing MAX_SAFE_INTEGER', () => {
  expect(() => transfer(100, Number.MAX_SAFE_INTEGER, 1)).toThrow(/overflow/i);
});
```

## Guard Catch

`hooks/rattle-contract-guard.js` (`PreToolUse`) flags `it.skip(...)` directly. It **warns** in `full` mode (default) and **hard-blocks** in `strict` mode:

```text
open-rattle (strict) detected in ledger.test.ts: test skip (.skip()).
Fix the root cause instead of suppressing checks or weakening contracts.
```

On `Stop` / `open-rattle check`, `node:test`/TAP and Jest/Vitest output parsing also fails if `skipped > 0` or `todo > 0` even when the test runner exits `0` (unless `allow_skipped = true`).

## Contract-First Fix

State the contract before touching implementation:

- `requires`: `from`, `to`, `amount` are safe non-negative integers; `amount > 0`.
- `ensures`: returns `{ from: old.from - amount, to: old.to + amount }` with both safe integers, or throws without mutating inputs.
- `invariant`: total supply `from + to` is conserved across every successful transfer.
- Effects & trust boundary: pure arithmetic only; database persistence lives outside this function.

```ts
// ledger.ts (pure core)
export interface TransferResult {
  readonly from: number;
  readonly to: number;
}

export function transfer(from: number, to: number, amount: number): TransferResult {
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || !Number.isSafeInteger(amount)) {
    throw new RangeError('inputs must be safe integers');
  }
  if (from < 0 || to < 0 || amount <= 0) {
    throw new RangeError('balances must be non-negative and amount positive');
  }
  if (amount > from) {
    throw new RangeError('insufficient funds');
  }
  if (to > Number.MAX_SAFE_INTEGER - amount) {
    throw new RangeError('recipient balance overflow');
  }
  return { from: from - amount, to: to + amount };
}
```

Re-enable the test with `it(...)` and run it directly.

## 3-Line Verdict

```text
Verified: node --test ledger.test.ts (all 4 cases pass, including MAX_SAFE_INTEGER overflow)
Open goals: none
Axioms: callers use integer minor units (cents); database locking enforces atomicity outside the pure core
```
