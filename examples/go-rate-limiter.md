# Go: Token-Bucket Rate Limiter

## Before (Agent Skips Flaky Burst Test)

A burst test fails sporadically because the limiter calls `time.Now()` directly inside `Allow()`. The agent skips the test instead of isolating the clock boundary:

```go
// limiter_test.go
func TestBurstAndRefill(t *testing.T) {
	t.SkipNow()
	// previously failed under CI scheduling jitter
}
```

## Guard Catch

`hooks/rattle-contract-guard.js` (`PreToolUse`) flags `t.SkipNow()` directly (along with `t.Skip()` and `t.Skipf()`). It **warns** in `full` mode (default) and **hard-blocks** in `strict` mode:

```text
open-rattle (strict) detected in limiter_test.go: skipped Go test (t.SkipNow()).
Fix the root cause instead of suppressing checks or weakening contracts.
```

If a test still runs with skips, `Stop` / `open-rattle check` also parses `go test -v` output (`-v` is required so Go emits `--- SKIP:`) and fails when skipped tests exceed zero (unless `allow_skipped = true`).

## Contract-First Fix

State the contract and separate pure refill math from wall-clock I/O:

- `requires`: `capacity > 0`, `refillPerSec > 0`, `now` is non-decreasing relative to `lastRefill`.
- `ensures`: `Allow(now)` returns `(allowed, nextState)` where `0 <= nextState.tokens <= capacity`; negative elapsed deltas clamp to `0` (never drain tokens on clock skew).
- `invariant`: pure `Step()` performs no I/O, allocates no memory, and never mutates the caller's `State`.
- Effects & trust boundary: `time.Now` lives only in the thin mutex-protected wrapper; `Step()` accepts an explicit `now time.Time`.

```go
// limiter.go
package limiter

import (
	"math"
	"time"
)

type State struct {
	Tokens     float64
	LastRefill time.Time
}

type Config struct {
	Capacity     float64
	RefillPerSec float64
}

func Step(cfg Config, s State, now time.Time) (bool, State) {
	elapsed := now.Sub(s.LastRefill).Seconds()
	if elapsed < 0 {
		elapsed = 0
	}
	tokens := math.Min(cfg.Capacity, s.Tokens+elapsed*cfg.RefillPerSec)
	last := s.LastRefill
	if now.After(last) {
		last = now
	}
	if tokens < 1 {
		return false, State{Tokens: tokens, LastRefill: last}
	}
	return true, State{Tokens: tokens - 1, LastRefill: last}
}
```

Drive `TestBurstAndRefill` with a deterministic synthetic `time.Time` base — zero sleeps, zero flakiness.

## 3-Line Verdict

```text
Verified: go test -race ./... (burst, gradual refill, and backward clock skew pass deterministically)
Open goals: none
Axioms: production wrapper supplies monotonic timestamps from Go's time.Now(); callers construct Config with positive finite floats
```
