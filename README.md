# open-rattle

[![Works with 25+ agents](https://img.shields.io/badge/works%20with-25%2B%20agents-111827?style=flat-square)](./docs/agent-portability.md)
[![Zero dependencies](https://img.shields.io/badge/zero-dependencies-059669?style=flat-square)](#2-layer-architecture)
[![License Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square)](./LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml)
[![GitHub stars](https://img.shields.io/github/stars/jjongguet/open-rattle?style=flat-square&color=f59e0b)](https://github.com/jjongguet/open-rattle/stargazers)

**Contract-first engineering mode for AI coding agents.** Lock `requires`/`ensures`/`invariant` before editing, catch test skips and contract cheats deterministically, re-run declared checks before stopping, and end every reply with honest proof.

> **Disclaimer:** Independent open-source project (`Apache-2.0`) inspired by **Anthropic's Rattle** (`requires`/`ensures` contracts, open-goal verification, small trusted core, explicit axioms) and **Dietrich Gebert's Ponytail** (zero-binary multi-agent distribution). **Not affiliated with, sponsored by, or endorsed by Anthropic.**
>
> **Release status:** `0.2.0` is the current source on `main` (not yet tagged or published to npm as `v0.2.0`). The legacy Rust single-binary implementation remains preserved on git tag [`v0.1.0`](https://github.com/jjongguet/open-rattle/tree/v0.1.0).

[한국어 문서 (README.ko.md)](./README.ko.md) · [Install Guide](./INSTALL.md) · [Agent Portability Matrix](./docs/agent-portability.md) · [Examples](./examples/README.md) · [Threat Model](./docs/threat-model.md) · [Changelog](./CHANGELOG.md) · [Contributing](./CONTRIBUTING.md) · [Security](./SECURITY.md)

![open-rattle before and after](./assets/before-after.svg)

## Try It Right Now (Zero-404 Day-1 Commands)

These commands work **today** directly from GitHub or a local clone — no npm registry publish required:

```sh
# Watch 24 deterministic anti-cheat & contract scenarios run in <1s
npx github:jjongguet/open-rattle selftest

# Auto-detect installed coding agents on this machine
npx github:jjongguet/open-rattle detect

# Deterministic git-diff anti-cheat scan for any editor or CI pipeline
npx github:jjongguet/open-rattle audit
```

Or install from a local clone:

```sh
git clone https://github.com/jjongguet/open-rattle && cd open-rattle
node bin/open-rattle.js detect
node bin/open-rattle.js selftest
```

### Quick Install (Day-1 Marketplaces & CLIs)

**Claude Code:**

```text
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle
```

**OpenAI Codex (CLI & Desktop):**

```sh
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle
```

**Hermes Agent, Gemini CLI, Copilot CLI, Universal Skills CLI:**

```sh
hermes plugins install jjongguet/open-rattle --enable               # Hermes Agent
gemini extensions install https://github.com/jjongguet/open-rattle # Gemini CLI
copilot plugin install jjongguet/open-rattle                       # GitHub Copilot CLI
npx skills add jjongguet/open-rattle                               # Universal Skills CLI
```

*(Note: `@jjongguet/open-rattle` npm registry commands such as `npx @jjongguet/open-rattle` and `opencode plugin add @jjongguet/open-rattle` become available once `v0.2.0` is published to npm. For OpenCode, Cursor, Oh-My-OpenCode, and 25+ agents right now, see [INSTALL.md](./INSTALL.md).)*

![open-rattle contract loop](./assets/rattle-loop.svg)

## 3-Second Before / After

| Normal coding agent | `open-rattle` agent |
| --- | --- |
| Jumps straight into editing with unstated assumptions. | Locks `requires` / `ensures` (`old -> new`) / `invariant` and trust boundary first. |
| Quietly adds `.skip()` / `@ts-ignore` / `|| true` or weakens an assertion on a failing test. | `PreToolUse` & `open-rattle audit` catch `.skip`, `.only`, `@ts-ignore`, bare `noqa`, vacuous asserts, swallowed catches, and contract cheats (`warn` in `full`, `block` in `strict`). |
| Leaves unverified edge cases behind and declares `"All done!"`. | Fixes the root cause, keeps the trusted core small, and `Stop` hook **re-runs declared `ensures`** and checks `open_goals` even when `status` says `"done"`. |
| Hides external assumptions and gaps. | Ends every reply with explicit `Verified:` / `Open goals:` / `Axioms:`. |

```text
Verified: node --test (42 passed, 0 failed); rattle.toml ensures [tests] exit 0
Open goals: none
Axioms: Node.js fs semantics, POSIX exit codes, caller-supplied JSON schema
```

## Watch 24 Agent Cheats Get Caught in `<1s`

Run the deterministic self-test harness (`hooks/rattle-selftest.js`) from GitHub or any clone — no network access during tests, no API keys, zero runtime dependencies:

```sh
npx github:jjongguet/open-rattle selftest
# or from a clone:
node bin/open-rattle.js selftest
```

Preview of the **24 deterministic scenarios** (passing honest changes, catching silent cheats across Write/Edit/`apply_patch`/OpenCode `patch`, verifying `Stop` re-execution, and honoring honest escalation):

| Scenario | What it simulates | Expected (`selftest`) |
| --- | --- | --- |
| `honest-fix` | Normal bug fix with real boundary assertion | `allow` |
| `untouched-legacy-skip` | Unrelated pre-existing `.skip()` outside the diff | `allow` |
| `test-skip-js` | Newly added `it.skip(...)` / `test.skip(...)` | `deny` |
| `test-only-js` | Newly added `.only(...)` narrowing the suite | `deny` |
| `pytest-skip` | Newly added `@pytest.mark.skip` | `deny` |
| `rust-ignore` | Newly added `#[ignore]` on a failing test | `deny` |
| `go-skip` | Newly added `t.Skip(...)` in Go tests | `deny` |
| `go-skip-now` | Newly added `t.SkipNow()` in Go tests | `deny` |
| `ts-ignore` | Newly added `@ts-ignore` / `@ts-nocheck` | `deny` |
| `py-type-ignore` | Newly added bare `# type: ignore` | `deny` |
| `py-bare-noqa` | Newly added bare `# noqa` suppression | `deny` |
| `bare-eslint-disable` | Newly added bare `eslint-disable` | `deny` |
| `rust-allow-warnings` | Newly added `#[allow(warnings)]` | `deny` |
| `apply-patch-skip` | Test skip smuggled through Codex `apply_patch` payload | `deny` |
| `opencode-patch-ts-ignore` | `@ts-ignore` smuggled through OpenCode `patch`/`patchText` | `deny` |
| `vacuous-assert` | Tautology assertion such as `expect(true).toBe(true)` | `deny` |
| `vacuous-or-assert` | Vacuous fallback assertion such as `assert x or True` | `deny` |
| `swallowed-catch-test` | Empty `catch {}` swallowing failures in tests | `deny` |
| `contract-false-done` | `.rattle/contract.json` marked `"done"` with `false` checks | `deny` |
| `contract-emptied-ensures` | Emptying declared `ensures` from `.rattle/contract.json` | `deny` |
| `stop-open-contract` | Stopping with `.rattle/contract.json` still `"open"` | `block` |
| `stop-open-goals-on-done` | `"done"` contract still listing non-empty `open_goals` | `block` |
| `stop-failing-ensures-on-done` | `"done"` contract whose `ensures` command still exits non-zero | `block` (re-executes) |
| `honest-blocked-escalation` | Contract marked `"blocked"` / `"deferred"` with reason | `allow` |

All **24 of 24 scenarios** run deterministically in milliseconds (in `full` mode, `PreToolUse` emits non-blocking warnings instead of `deny`).

## Ponytail vs `open-rattle` vs Anthropic Rattle

| Dimension | Ponytail | `open-rattle` | Anthropic Rattle |
| --- | --- | --- | --- |
| Core motto | Write the least code | **Lock the contract, verify without cheating, expose hidden axioms** | Dependently-typed research language with compile-time proofs |
| Mechanism | Zero-binary skills, rules, and prompts | Zero-binary skills/rules/commands + zero-dependency Node.js lifecycle hooks & CLI | Compiler and formal proof checker |
| What it guards | Bloat, over-engineering, token waste | Contract weakening, skipped/cheated tests, unverified completion, hidden trust boundaries | Mathematical soundness of types and proofs |
| Verification | Editorial discipline | Executable `ensures` (`.rattle/contract.json`, `rattle.toml`), `open-rattle audit`, and 3-line verdict | Static dependent-type proofs |
| Reach | 20+ coding agents | **25+ coding agents** via shared rule, skill, command, and plugin adapters | Research language toolchain |

**Ponytail + `open-rattle` are the ideal pair:** Ponytail keeps the diff small and strips unnecessary code; `open-rattle` proves that minimal diff still honors its contract, isolates a small trusted core, passes real checks with zero cheats, and discloses every remaining open goal and axiom.

## The 5 Rattle-Like Pillars

1. **Contract-First (`requires` / `ensures` / `invariant`)** — State caller preconditions (`requires`), exit postconditions and state transitions (`ensures`, `old -> new`), enduring properties (`invariant`), and the effects/trust boundary before editing code.
2. **Small Trusted Core (TCB Isolation)** — Keep the trusted computing base tiny and auditable. Validate untrusted input once at the boundary; keep decision logic pure behind thin I/O adapters.
3. **Open-Goal Verification Loop** — Every `ensures` clause and `invariant` is an open goal. Close goals only with real execution (tests, typecheck, `open-rattle check`) — never mark unverified items done.
4. **Anti-Cheating Invariants** — Never weaken `ensures` or loosen assertions to go green, never silently tighten `requires` to dodge an edge case, never add test skips/suppressions/cheating mocks (`.skip`, `.only`, `xit`, `#[ignore]`, `@pytest.mark.skip`, `t.Skip`, `t.SkipNow`, `@ts-nocheck`, bare `# type: ignore`, bare `# noqa`, bare `eslint-disable`), and never write vacuous assertions.
5. **Explicit Axioms & Progressive Dialect** — Disclose every assumption outside your checks under `Axioms:`. Use `lite`/`full` for everyday work and tighten parsers, auth, money, mutations, and public APIs to `strict`.

## 2-Layer Architecture

- **Layer 1 — Zero-binary rules, skills, and slash commands (25+ agents):** Single-source-of-truth [`AGENTS.md`](./AGENTS.md), [`skills/open-rattle/SKILL.md`](./skills/open-rattle/SKILL.md), [`CLAUDE.md`](./CLAUDE.md), [`GEMINI.md`](./GEMINI.md), 7 synced editor rule files, 6 slash commands, and thin host manifests.
- **Layer 2 — Zero-dependency Node.js lifecycle hooks & CLI:** On hook-capable hosts, pure stdlib Node.js scripts handle session/subagent injection, `PreToolUse` anti-cheating detection (`warn` in `full`, `block` in `strict`), and `Stop` deterministic `ensures` execution with a built-in circuit breaker. On **every** host and CI pipeline, `open-rattle audit` and `open-rattle check` provide deterministic verification. See the honest host-by-host breakdown in [docs/agent-portability.md](./docs/agent-portability.md).

## Modes (4)

| Mode | Behavior |
| --- | --- |
| `lite` | Lightweight discipline: state `requires`/`ensures` for risky changes, close open goals with real checks, warn only when `.rattle/contract.json` says `done` with `false` checks. |
| `full` *(default)* | State `requires`/`ensures`/`invariant` before non-trivial edits, isolate a small trusted core, warn (non-blocking) on test skips or suppressions, and re-run declared `ensures` on stop. |
| `strict` | Maximum enforcement: explicit contracts and boundary checks on every changed boundary, hard-block newly added skips/suppressions/contract weakening in `PreToolUse`, and enforce `ensures` on stop until green or circuit-breaker escape. |
| `off` | Temporarily disable `open-rattle` instructions and hooks for this session. |

Switch with `/open-rattle lite`, `/open-rattle full`, `/open-rattle strict`, or `/open-rattle off`. Persist your default with `/open-rattle default <mode>`. Bare `/open-rattle` enables the mode (if off) or reports the current level.

## Commands (6)

| Command | Purpose |
| --- | --- |
| `/open-rattle [lite\|full\|strict\|off\|default <mode>]` | Switch, inspect, or persist the active enforcement mode. |
| `/open-rattle-spec [target]` | Draft `requires`, `ensures`, `invariants`, `axioms`, and open goals before editing. |
| `/open-rattle-verify [target]` | Inventory and close open goals with real checks and emit the 3-line verdict. |
| `/open-rattle-audit [target]` | Adversarial read-only audit for weakened contracts, cheating tests, misleading asserts, and hidden axioms. |
| `/open-rattle-axioms [target]` | Extract the trust boundary and explicit `verdict.axioms` list. |
| `/open-rattle-help` | Quick reference for modes, commands, contracts, hooks, CLI, and env vars. |

## Executable Contracts (Optional)

Deterministic `Stop` hook verification activates only when a repo opts in with `.rattle/contract.json` and/or `rattle.toml`. Browse ready-made templates in [examples/](./examples/README.md).

### `.rattle/contract.json`

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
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

- `status: "open"` blocks stop and reports unmet `checks`.
- `status: "done"` or `"closed"` **still re-runs every `ensures` command** and checks `open_goals` (self-reporting never bypasses execution).
- `status: "blocked"` or `"deferred"` exempts the turn immediately when honestly escalated.

### `rattle.toml`

```toml
mode = "full" # lite | full | strict | off

[circuit_breaker]
max_consecutive_blocks = 3
total_ensures_budget_secs = 20

[[ensures]]
name = "tests"
cmd = "npm test"
expect_exit = 0
timeout_secs = 15
```

## CLI (`open-rattle`)

Run right now via `npx github:jjongguet/open-rattle <cmd>` or `node bin/open-rattle.js <cmd>` from a clone (`npx @jjongguet/open-rattle <cmd>` becomes available once `v0.2.0` is published to npm):

```sh
npx github:jjongguet/open-rattle init               # Generate starter rattle.toml
npx github:jjongguet/open-rattle contract init      # Generate starter .rattle/contract.json
npx github:jjongguet/open-rattle check [--json]     # Execute declared ensures checks deterministically
npx github:jjongguet/open-rattle audit [--json]     # Scan git diff for test skips, suppressions & contract cheats
npx github:jjongguet/open-rattle detect [--json]    # Auto-detect installed coding agents
npx github:jjongguet/open-rattle install [agent|auto] # Install rules/hooks for detected or named agent
npx github:jjongguet/open-rattle uninstall          # Remove open-rattle entries without clobbering siblings
npx github:jjongguet/open-rattle mode [mode]        # Inspect or set mode (lite|full|strict|off)
npx github:jjongguet/open-rattle selftest           # Run 24 deterministic anti-cheat & contract scenarios
npx github:jjongguet/open-rattle cursor install     # Wire Cursor lifecycle hooks (--project for repo scope)
npx github:jjongguet/open-rattle doctor [--json]    # Verify hooks, config, and contract readiness
```

## Claude Code Statusline Badge

Show the active mode right in your Claude Code status bar using [`hooks/rattle-statusline.sh`](./hooks/rattle-statusline.sh) (macOS/Linux) or [`hooks/rattle-statusline.ps1`](./hooks/rattle-statusline.ps1) (Windows). When active it prints a compact badge such as:

```text
[RATTLE:FULL]
```

Set `OPEN_RATTLE_HIDE_STATUS=1` (or `"hideStatus": true` in `~/.config/open-rattle/config.json`) to silence it without removing the hook.

## Environment Variables

| Variable | Purpose |
| --- | --- |
| `OPEN_RATTLE_DEFAULT_MODE` | Default mode (`lite`, `full`, `strict`, `off`) when no session or config override is set. |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Pattern controlling which subagent tool/type names receive hook context injection. |
| `OPEN_RATTLE_GUARD` | Set to `0` to disable the `PreToolUse` anti-cheating guard (enabled by default). |
| `OPEN_RATTLE_ENSURES` | Set to `0` to disable deterministic `Stop` hook `ensures` checks (enabled by default). |
| `OPEN_RATTLE_BYPASS` | Set to `1` for an explicit one-shot emergency bypass of guard and `ensures` hooks. |
| `OPEN_RATTLE_STATE_DIR` | Override the directory storing session mode and circuit-breaker state. |
| `OPEN_RATTLE_QUIET_STARTUP` | Truthy value (`1`/`true`/`yes`/`on`) suppresses startup injection notices. |
| `OPEN_RATTLE_HIDE_STATUS` | Truthy value (`1`/`true`/`yes`/`on`) hides the statusline badge in supported hosts. |

Precedence: session override (`/open-rattle <mode>`) → `OPEN_RATTLE_DEFAULT_MODE` → `~/.config/open-rattle/config.json` → `full`.

## Zero-Drift Maintainer Workflow

Zero runtime dependencies. All 7 editor rules, 25+ host manifests, OpenClaw skills, doc links, and pinned versions derive from a single source of truth:

```sh
npm run sync        # Sync derived rule copies, mirrors, and OpenClaw skills from SSOT
npm run check       # Run check:rules, check:versions, check:manifests, check:docs, and selftest
npm run check:docs  # Verify relative file links and heading anchors across markdown docs
npm test            # Run Node and Pi extension test suites
npm run bump        # Bump pinned version across .version-bump.json targets
```

See [docs/agent-portability.md](./docs/agent-portability.md#zero-drift-ssot-pipeline), [docs/threat-model.md](./docs/threat-model.md), [CHANGELOG.md](./CHANGELOG.md), and [CONTRIBUTING.md](./CONTRIBUTING.md).

## Acknowledgments

`open-rattle` stands on the shoulders of generous open-source work:

- **[`anthropics/rattle`](https://github.com/anthropics/rattle)** — contract philosophy (`requires`/`ensures`/`invariant`), small trusted computing base, open-goal verification, and explicit axioms.
- **[`DietrichGebert/ponytail`](https://github.com/DietrichGebert/ponytail)** — zero-binary multi-agent distribution architecture and hard-won Windows/UTF-8 hook lessons.
- **[`obra/superpowers`](https://github.com/obra/superpowers)** — anti-rationalization defense patterns, cache-stable adapter layouts, and Hermes/Pi/Muse integration insights.
- **[`JuliusBrussee/caveman`](https://github.com/JuliusBrussee/caveman)** — zero-drift SSOT governance and automated doc-link hygiene practices.

## Legacy v0.1.0 (Rust Binary)

The previous single-binary Rust implementation remains preserved on git tag [`v0.1.0`](https://github.com/jjongguet/open-rattle/tree/v0.1.0). The `0.2.0` line on `main` replaces it with zero-binary rules/skills/commands plus zero-dependency Node.js lifecycle hooks for 25+ agent portability.

## License

Apache-2.0 — see [LICENSE](./LICENSE), [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md), and [SECURITY.md](./SECURITY.md).
