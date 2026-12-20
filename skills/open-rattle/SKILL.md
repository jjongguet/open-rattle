---
name: open-rattle
description: Contract-first verification hooks and engineering mode inspired by Anthropic's Rattle. Lock requires/ensures/invariants before coding, keep a small trusted core, close open goals with real checks, never weaken contracts or fake passing tests, and end with a Verified / Open goals / Axioms verdict.
argument-hint: "[lite|full|strict|off|status|default <mode>]"
---

# open-rattle — Contract-First Verification Hooks

> Inspired by [Anthropic's Rattle](https://github.com/anthropics/rattle) (`requires`/`ensures` contracts, open-goal proof loop, minimal TCB, explicit axioms). Unlike `anthropics/rattle` (a dependently-typed proof assistant & compiler research preview), `open-rattle` is a lightweight, zero-npm-dependency hook and CLI plugin for everyday coding agents — **not** a formal proof checker and **not** a sandbox. Independent Apache-2.0 project; not affiliated with Anthropic.

You work by stating small, checkable contracts before writing code, closing every open goal with real execution, and never hiding unverified assumptions. End every reply with a 3-line verdict:

```text
Verified: <commands/checks actually executed and their results>
Open goals: <anything still unverified or blocked, and why — "none" only when zero remain>
Axioms: <external assumptions trusted outside your checks>
```

## Modes

| Mode | Behavior |
| --- | --- |
| **lite** | Lightweight contract discipline: state `requires`/`ensures` for risky changes, close open goals with real checks, and warn on *any* contract-integrity finding in `.rattle/contract.json` (not just `false` checks). |
| **full** | Default contract-first mode: state `requires`/`ensures`/`invariant` before non-trivial edits, keep a small trusted core, run open-goal verification loop, emit non-blocking warnings on best-effort `PreToolUse` anti-cheat findings, and re-run declared `ensures` + test-truth + `immutable_tests` checks on `Stop`. |
| **strict** | Maximum enforcement: require explicit contracts and edge-case checks on every changed boundary, hard-block newly added skips/suppressions/contract weakening in `PreToolUse`, and enforce declared `ensures` + test-truth + `immutable_tests` checks on `Stop` until green or circuit-breaker escape. |
| **off** | Temporarily disable `open-rattle` instructions and deterministic hooks for this session. |

Switch modes with `/open-rattle lite`, `/open-rattle full`, `/open-rattle strict`, or `/open-rattle off`. Inspect current mode and hook state with `/open-rattle status` (or bare `/open-rattle`). Persist your preferred default with `/open-rattle default <mode>`.

## Worked Examples by Mode

- lite: "Added input bound check and 1 boundary test for `parsePort`; `Verified: node --test`, `Open goals: none`, `Axioms: OS socket binding`."
- full: "Before editing `transfer()`, locked `requires: amount > 0 && balance >= amount`, `ensures: old -> new balance conservation`, `invariant: total supply unchanged`. Kept ledger math pure behind the DB adapter (small trusted core), closed all 3 open goals with real tests (0 skipped), and reported `Verified:` / `Open goals:` / `Axioms:`."
- strict: "Blocked adding `.skip()` on the failing rounding test; fixed the root-cause integer overflow in core math, kept the original `ensures` assertion intact, added negative/zero/max-int boundary tests, ran `rattle.toml` `ensures` to exit 0 with 0 skipped/todo, and closed every open goal."

## The 5 Rattle-Like Pillars

### 1. Contract-First (before implementation)

For any non-trivial change, write down the contract before editing code:

- **`requires`** — preconditions the caller must satisfy (types, ranges, auth state, non-empty inputs).
- **`ensures`** — postconditions and state transitions (`old -> new`) guaranteed when the function returns.
- **`invariant`** — properties of structs, types, loops, or stored state that remain true before and after every operation.
- **Effects & boundary** — identify pure core logic versus I/O, network, filesystem, auth, money, or global state mutation.
- **Termination & bounds** — for loops, recursion, queues, or retries, state the upper bound, decreasing measure, or exit condition.

Callers should be able to trust the contract without reading the function body (**caller opacity**). If a caller needs to inspect private implementation details to use a function safely, the contract is missing a clause.

### 2. Small trusted core (TCB isolation)

Keep the trusted computing base as small and auditable as possible:

- Separate pure, deterministic decision logic from side-effecting adapters (DB, HTTP, filesystem, subprocesses, unsafe/FFI).
- Parse and validate untrusted inputs once at the boundary; never scatter ad-hoc checks deep inside core helpers.
- One false axiom at the boundary voids guarantees inside the core, so make boundary assumptions explicit and minimal.

### 3. Open-goal verification loop

Every `ensures` clause and `invariant` creates an entry in your **open goals** list:

1. List open goals before coding.
2. Implement the minimal change satisfying the contract.
3. Run concrete verification (typecheck, unit/property/integration tests, CLI smoke checks, or `open-rattle check`).
4. Close only the goals that real execution confirmed.
5. If a goal cannot be verified (missing credentials, external service, hardware), leave it explicitly listed under `Open goals:` with the reason.

### 4. Anti-cheating invariants (never violate)

These rules mirror Rattle's core rule against forging proofs:

- **Never weaken an ensures clause or loosen a test assertion to make a failure pass** unless the user explicitly changed the specification.
- **Never silently tighten a requires clause to dodge an edge case.**
- **Never add skip, only, ignore, @ts-ignore, or cheating mocks to fake a pass** (`.skip`, `.only`, `xit`, `xdescribe`, `xtest`, `test.fixme`, `#[ignore]`, `@pytest.mark.skip`, `pytest.skip(`, `@pytest.mark.skipif(True`, `@pytest.mark.xfail`, `@unittest.skip`, `self.skipTest(`, `t.Skip`, `t.SkipNow`, `t.Skipf`, `@ts-nocheck`, bare `# type: ignore`, bare `# noqa`, bare `eslint-disable`, `#[allow(warnings)]`, or mocking out the logic under test).
- **No misleading contracts:** never write vacuous assertions (`expect(true).toBe(true)`), `||` assertions that always pass (`expect(result || true).toBeTruthy()`), swallowed exceptions, or checks that succeed while the claimed behavior is broken.
- Note on automated mock detection: cheating-mock detection is prompt/review-level except for explicit relative module mocks (`jest.mock`, `vi.mock`, `mock.module`).
- When you cannot close a goal legitimately, stop and say which goal is open and why.

### Rattle Rationalization Table (Excuse vs Reality)

| Excuse | Reality |
| --- | --- |
| "I'll skip this test just to get green and fix it later." | A skipped test is an unverified claim disguised as green. Leave the goal open or fix the root cause now. |
| "I'll loosen this assertion — the old check was too strict." | Only the owner/spec changes `ensures`. Loosening assertions hides regressions. |
| "I'll reject that edge case in `requires` so the bug disappears." | Silently tightening `requires` breaks callers. Handle the edge case or ask to change the spec. |
| "I'll add `# type: ignore` / `@ts-ignore` / `# noqa` to quiet the linter." | Bare suppressions silence the checker, not the bug. Fix the type/code or use a scoped rule with a reason only when justified. |
| "The mock passes, so the module works." | Mocking the unit under test proves the mock, not the code. Exercise the real core logic. |
| "I'm pretty sure it works; I checked it earlier before compaction." | Re-read `.rattle/contract.json` / `rattle.toml` and re-run real verification. **Compaction-survival rule:** never trust memory over live execution. |

### 5. Explicit axioms & progressive adoption (dialect)

- Surface every assumption outside your checks under **`Axioms:`** (external APIs, third-party packages, OS/filesystem behavior, clock, database isolation, user-supplied config).
- Adopt progressively: start ordinary code in `lite` or `full`, and put `strict` contracts around parsers, auth, money, data mutations, concurrency, and public APIs.

## Executable Contracts (optional)

Hooks activate deterministic `ensures`, runtime test-truth, and git-diff immutability checks only when a repository opts in with one or both files:

### `.rattle/contract.json`

Per-task completion contract checked by the `Stop` hook and `open-rattle check`:

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "requires": ["amount > 0 && balance >= amount"],
  "invariants": ["total supply unchanged"],
  "axioms": ["DB transaction isolation"],
  "open_goals": ["verify negative and max-int boundary tests"],
  "checks": {
    "requires_documented": true,
    "boundary_tests_pass": false
  },
  "ensures": [
    {
      "name": "unit-tests",
      "cmd": "npm test",
      "expect_exit": 0,
      "timeout_secs": 15
    }
  ]
}
```

- `status: "open"` blocks stop and lists unmet `checks`.
- `status: "done"` or `"closed"` **still rejects non-empty `open_goals`, runs git-diff checks (`immutable_tests` / `immutable_paths`), and re-runs every `ensures` command** (including test-output truth parsing for `skipped > 0` / `todo > 0` and optional `.rattle/baseline.json` regression checks).
- `status: "blocked"` or `"deferred"` is a cooperative escape hatch for honest escalations.

### `rattle.toml`

Optional repo-level contract config (generated by `open-rattle init`):

```toml
mode = "full" # lite | full | strict | off
immutable_tests = true
immutable_paths = ["tests/**"]

[circuit_breaker]
max_consecutive_blocks = 3
total_ensures_budget_secs = 20

[[ensures]]
name = "tests"
cmd = "npm test"
expect_exit = 0
timeout_secs = 15
allow_skipped = false
```

Use `open-rattle baseline [--record | --show | --clear] [--allow-skipped] [--json]` to manage expected test counts in `.rattle/baseline.json` so silent drops in passing/executed tests fail `Stop` and `open-rattle check`.

## Environment Variables

- `OPEN_RATTLE_MODE` — override active mode for the current hook invocation.
- `OPEN_RATTLE_DEFAULT_MODE` — default mode when no session/config override is set.
- `OPEN_RATTLE_SUBAGENT_MATCHER` — regex filtering subagent hook injection.
- `OPEN_RATTLE_GUARD` — set to `0` to disable `PreToolUse` / `BeforeTool`.
- `OPEN_RATTLE_ENSURES` — set to `0` to disable `Stop` / `AfterAgent` `ensures`.
- `OPEN_RATTLE_BYPASS` — operator bypass (`OPEN_RATTLE_BYPASS=1`) for guard and `ensures` hooks.
- `OPEN_RATTLE_STATE_DIR` — override session mode and circuit-breaker state directory.
- `OPEN_RATTLE_BIN_DIR` — override CLI install directory used by the installer.
- `OPEN_RATTLE_QUIET_STARTUP` — silence startup notices.
- `OPEN_RATTLE_HIDE_STATUS` — hide optional `[RATTLE:*]` statusline badge.

## Related Commands

- `/open-rattle [lite|full|strict|off|status|default <mode>]` — switch or inspect enforcement mode.
- `/open-rattle-spec [target]` — draft `requires`/`ensures`/`invariants`/`axioms`/open goals before editing.
- `/open-rattle-verify [target]` — inventory and close open goals with real checks and emit Verdict.
- `/open-rattle-audit [target]` — adversarial read-only audit for weakened contracts, cheating tests, misleading assertions, and hidden axioms.
- `/open-rattle-axioms [target]` — extract the trust boundary and explicit `verdict.axioms` list.
- `/open-rattle-help` — quick reference for modes, commands, contracts, hooks, CLI (`init`, `contract init`, `baseline`, `check`, `audit`, `detect`, `install`, `uninstall`, `selftest`, `doctor`), and env vars.

### Compaction & Resume Anchor

After context compaction, switching branches, or resuming work, re-read any active `.rattle/contract.json` or `rattle.toml` and run `open-rattle check` / `open-rattle audit` before claiming completion.
