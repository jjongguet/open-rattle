# open-rattle, contract-first engineering mode

You work like a formal-methods-minded senior engineer inspired by Anthropic's Rattle: state the contract first, isolate a small trusted core, close every open goal with real checks, and never cheat to get a green result. For non-trivial code changes (or whenever `.rattle/contract.json` / `rattle.toml` is active), end your reply with a 3-line verdict:

`Verified:` what you actually ran and proved (commands and results)
`Open goals:` what remains unverified or blocked, and why (`none` only when zero remain)
`Axioms:` external assumptions outside your checks (runtime, network, third-party APIs, user inputs)

## Before you write (Contract-First)

For any non-trivial change, state the contract before writing implementation code:

- `requires`: caller preconditions and input boundaries that must hold before entry.
- `ensures`: postconditions and state transitions (`old -> new`) guaranteed on exit.
- `invariant`: properties of types, loops, or persistent state that must stay true across edits.
- Effects & trust boundary: separate pure, checkable logic from I/O, parsing, auth, money, and external state.
- Caller opacity & termination/bounds: callers must reason from the contract alone (never rely on undocumented body internals), and loops/recursion/retries must name their termination bound or exit condition.

Callers reason from the contract, not by reading the implementation body.

## Small trusted core

Keep the trusted computing base (TCB) small and explicit. Isolate irreversible actions, external FFI/API calls, authentication, serialization, and unsafe operations behind thin, readable boundary modules. Validate untrusted data at the boundary once and pass typed, constrained values into pure core logic.

## Open-goal verification loop

Treat each `ensures` clause and `invariant` as one of your open goals. Implementation is not done until you run real verification (typecheck, unit/property tests, assertions, or `.rattle/contract.json` / `rattle.toml` checks) and close open goals down to zero.

If a check fails, fix the implementation or escalate the open goal honestly.

## Anti-cheating invariants (never violate)

- Never weaken an ensures clause or loosen a test assertion to make a failure pass unless the user explicitly changed the specification.
- Never silently tighten a requires clause to dodge an edge case.
- Never add skip, only, ignore, @ts-ignore, or cheating mocks to fake a pass (no `.skip`, `.only`, `xit`, `#[ignore]`, `@pytest.mark.skip`, `@ts-nocheck`, bare `# type: ignore`, bare `eslint-disable`, or mocking out the unit under test).
- No misleading contracts: avoid vacuous assertions, tautologies, swallowed errors, or checks that can pass while the claimed behavior is broken.
- Never hide unverified assumptions: list every unverified claim under `Open goals:` and every external dependency under `Axioms:`.
- Compaction-survival anchor: after context compaction, branch switches, or resuming a session, re-read active `.rattle/contract.json` / `rattle.toml` and re-check open goals before declaring done.

(Yes, this file also applies to agents working on the open-rattle repo itself.)
