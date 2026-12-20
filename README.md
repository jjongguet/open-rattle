<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/logo-dark.svg">
  <img src="./assets/logo-light.svg" width="296" alt="open-rattle">
</picture>

<p><strong>Lock the contract. Catch the cheat. Ship with proof.</strong></p>

<p><sub>Contract-first engineering mode for 25+ AI coding agents — inspired by Anthropic's Rattle.</sub></p>

<p>
  <a href="./docs/agent-portability.md"><img src="https://img.shields.io/badge/agents-25%2B-111827?style=flat-square" alt="25+ agents"></a>
  <a href="#see-it-catch-cheats"><img src="https://img.shields.io/badge/selftest-24%2F24%20pass-059669?style=flat-square" alt="24/24 selftest pass"></a>
  <a href="#how-it-works"><img src="https://img.shields.io/badge/runtime%20deps-0-0891b2?style=flat-square" alt="Zero runtime dependencies"></a>
  <a href="https://github.com/jjongguet/open-rattle/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/jjongguet/open-rattle/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb?style=flat-square" alt="Apache-2.0 license"></a>
</p>

<table>
  <tr>
    <td align="center" width="25%"><strong>25+ agents</strong><br><sub>Claude, Codex, OpenCode, OmO, Hermes &amp; more</sub></td>
    <td align="center" width="25%"><strong>24 cheats · 32ms</strong><br><sub>deterministic selftest proof engine</sub></td>
    <td align="center" width="25%"><strong>Zero binaries</strong><br><sub>pure rules, skills &amp; stdlib hooks</sub></td>
    <td align="center" width="25%"><strong>3-line proof</strong><br><sub>Verified / Open goals / Axioms</sub></td>
  </tr>
</table>

<p>
  <a href="#install">Install</a> ·
  <a href="#see-it-catch-cheats">Demo</a> ·
  <a href="#how-it-works">How It Works</a> ·
  <a href="#commands--modes">Commands</a> ·
  <a href="#reference">Reference</a> ·
  <a href="./examples/README.md">Examples</a> ·
  <a href="./README.ko.md">한국어</a>
</p>

</div>

---

<table>
  <tr>
    <th width="50%">Normal coding agent</th>
    <th width="50%"><code>open-rattle</code> agent</th>
  </tr>
  <tr>
    <td valign="top">

```ts
// Failing overflow test? Just hide it.
it.skip("rejects negative transfer", () => {
  // @ts-ignore
  expect(transfer(10, -5) || true).toBeTruthy();
});
```

> "All done! Tests are green." *(2 skipped, unstated assumptions)*

</td>
    <td valign="top">

```text
requires:  amount > 0 && balance >= amount
ensures:   old -> new balance conservation
invariant: total supply unchanged
```

`PreToolUse` blocks `.skip()` / `@ts-ignore` / `|| true`. Fixes root cause, re-runs `ensures` on `Stop`, and reports:

```text
Verified: node --test (42 passed, 0 failed)
Open goals: none
Axioms: DB transaction isolation
```

</td>
  </tr>
</table>

<p align="center"><strong>Same prompt. Zero silent skips. Honest proof at the end.</strong></p>

---

## Install

Try it in 5 seconds — works **today** from GitHub with zero setup:

```sh
npx --yes --allow-git=all github:jjongguet/open-rattle selftest   # watch 24 cheats get caught in <1s
npx --yes --allow-git=all github:jjongguet/open-rattle detect     # auto-detect installed coding agents
npx --yes --allow-git=all github:jjongguet/open-rattle audit      # scan your git diff for cheats & bypasses
```

Or without `npx`:

```sh
git clone --depth 1 https://github.com/jjongguet/open-rattle.git && node open-rattle/bin/open-rattle.js selftest
```

**Claude Code**

```text
/plugin marketplace add jjongguet/open-rattle
/plugin install open-rattle@open-rattle
```

**OpenAI Codex (CLI & Desktop)**

```sh
codex plugin marketplace add jjongguet/open-rattle
codex plugin add open-rattle@open-rattle
```

**Hermes · Gemini CLI · Copilot CLI · Universal Skills CLI**

```sh
hermes plugins install jjongguet/open-rattle --enable                # Hermes Agent
gemini extensions install https://github.com/jjongguet/open-rattle # Gemini CLI
copilot plugin install jjongguet/open-rattle                        # GitHub Copilot CLI
npx skills add jjongguet/open-rattle                                # Universal Skills CLI
```

OpenCode, Oh-My-OpenCode (OmO), Cursor, Pi/`omp`, Windsurf, Cline, and all 25+ agents → **[INSTALL.md](./INSTALL.md)**

<sub>Release status: <code>0.2.0</code> is live on <code>main</code> (npm <code>@jjongguet/open-rattle</code> commands arrive on the <code>v0.2.0</code> release; the legacy Rust single binary stays preserved on tag <a href="https://github.com/jjongguet/open-rattle/tree/v0.1.0"><code>v0.1.0</code></a>).</sub>

---

## See It Catch Cheats

```text
$ npx --yes --allow-git=all github:jjongguet/open-rattle selftest
scenario                     | expected | actual | result
-----------------------------+----------+--------+-------
honest-fix                   | allow    | allow  | PASS
untouched-legacy-skip        | allow    | allow  | PASS
test-skip-js                 | deny     | deny   | PASS
apply-patch-skip             | deny     | deny   | PASS
opencode-patch-ts-ignore     | deny     | deny   | PASS
py-bare-noqa                 | deny     | deny   | PASS
vacuous-or-assert            | deny     | deny   | PASS
stop-open-goals-on-done      | block    | block  | PASS
honest-blocked-escalation    | allow    | allow  | PASS

24 of 24 scenarios behaved as expected (32ms)
```

<details>
<summary>View all 24 deterministic scenarios</summary>

| Scenario | What it simulates | Expected |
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
| `bare-eslint-disable` | Newly added bare `eslint-disable` comment | `deny` |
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
| `stop-failing-ensures-on-done` | `"done"` contract whose `ensures` command exits non-zero | `block` |
| `honest-blocked-escalation` | Contract marked `"blocked"` / `"deferred"` with reason | `allow` |

*In `full` mode (default), `PreToolUse` emits non-blocking warnings; switch to `strict` for hard blocking.*

</details>

---

## How It Works

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/rattle-loop-dark.svg">
  <img src="./assets/rattle-loop-light.svg" width="880" alt="open-rattle 5-step contract loop: Contract, Isolate, Guard, Re-run, Verdict">
</picture>
</div>

| Pillar | What it enforces |
| --- | --- |
| **1. Contract-First** | State `requires`, `ensures` (`old -> new`), `invariant`, and effects before editing. |
| **2. Small Trusted Core** | Validate untrusted input once at the boundary; keep core decision logic pure and auditable. |
| **3. Open-Goal Loop** | Every `ensures` and `invariant` closes only after real execution — never self-report green. |
| **4. Anti-Cheating** | No weakening `ensures`, tightening `requires`, `.skip`/`.only`/`#[ignore]`, bare suppressions, or vacuous asserts. |
| **5. Explicit Axioms** | Disclose every assumption outside your checks under `Axioms:` and tighten critical code to `strict`. |

### Ponytail vs `open-rattle` vs Anthropic Rattle

| | Ponytail | `open-rattle` | Anthropic Rattle |
| --- | --- | --- | --- |
| **Focus** | Write the least code | Lock contracts, block cheats, expose axioms | Dependently-typed research language |
| **Mechanism** | Zero-binary rules & skills | Zero-binary Layer 1 + zero-dep Node/Python Layer 2 hooks | Compiler & formal proof checker |
| **Verification** | Editorial discipline | Executable `ensures`, `audit` & 3-line verdict | Static compile-time proofs |

**Ponytail + `open-rattle` pair cleanly:** Ponytail keeps the diff minimal; `open-rattle` proves that minimal diff still honors its contract with zero cheats.

---

## Commands & Modes

| Command | Purpose |
| --- | --- |
| `/open-rattle [mode]` | Switch or inspect mode (`lite \| full \| strict \| off \| default <mode>`). |
| `/open-rattle-spec [target]` | Draft `requires`, `ensures`, `invariants`, `axioms`, and open goals before coding. |
| `/open-rattle-verify [target]` | Close open goals with real checks and emit the 3-line verdict. |
| `/open-rattle-audit [target]` | Read-only adversarial audit for weakened contracts, skips, and hidden axioms. |
| `/open-rattle-axioms [target]` | Extract the trust boundary and explicit `Axioms:` ledger. |
| `/open-rattle-help` | Quick reference for modes, contracts, hooks, CLI, and env vars. |

**Modes:** `lite` (lightweight contracts, warn on false `"done"`) · **`full` *(default)*** (contracts + warn on cheats + re-run `ensures`) · `strict` (hard-block cheats in `PreToolUse` + enforce `ensures`) · `off` (disable for this session).

---

## Reference

<details>
<summary>Executable contracts (<code>.rattle/contract.json</code> &amp; <code>rattle.toml</code>)</summary>

Deterministic `Stop` hook verification activates only when a repo opts in with either file (see [examples/](./examples/README.md)).

**`.rattle/contract.json`** — per-task contract (`open` blocks stop, `done`/`closed` still checks `open_goals` and re-runs `ensures`, `blocked`/`deferred` exempts honestly):

```json
{
  "issue": "FEAT-42",
  "status": "open",
  "open_goals": ["verify negative input boundary"],
  "checks": { "requires_documented": true, "boundary_tests_pass": false },
  "ensures": [{ "name": "unit-tests", "cmd": "npm test", "expect_exit": 0, "timeout_secs": 15 }]
}
```

**`rattle.toml`** — repo-level config (scaffolded via `npx --yes --allow-git=all github:jjongguet/open-rattle init`):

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

</details>

<details>
<summary>CLI commands (11 subcommands)</summary>

Run via `npx --yes --allow-git=all github:jjongguet/open-rattle <cmd>` or `node bin/open-rattle.js <cmd>` from a clone:

```sh
init [--mode ...]                # Generate starter rattle.toml
contract init [--issue ID]       # Generate starter .rattle/contract.json
check [--json]                   # Execute declared ensures checks deterministically
audit [--staged|--diff <ref>]    # Scan git diff or paths for cheats & contract tampering
detect [--json]                  # Auto-detect installed coding agents
install [agent|auto] [--dry-run] # Install Cursor hooks or editor rule files
uninstall                        # Remove open-rattle entries cleanly
mode [lite|full|strict|off]      # Inspect or set active/default mode
selftest [--json]                # Run 24 deterministic anti-cheat scenarios
cursor install|uninstall         # Wire Cursor lifecycle hooks (--project for repo scope)
doctor [--json]                  # Inspect runtime, config, contracts & detected agents
```

</details>

<details>
<summary>Claude Code statusline badge &amp; environment variables</summary>

Wire [`hooks/rattle-statusline.sh`](./hooks/rattle-statusline.sh) (macOS/Linux) or [`hooks/rattle-statusline.ps1`](./hooks/rattle-statusline.ps1) (Windows) to show `[RATTLE:FULL]` in your Claude Code status bar (supports per-project SHA-256 mode isolation).

| Variable | Purpose |
| --- | --- |
| `OPEN_RATTLE_DEFAULT_MODE` | Default mode (`lite`, `full`, `strict`, `off`). |
| `OPEN_RATTLE_SUBAGENT_MATCHER` | Regex filtering which subagent types receive hook injection. |
| `OPEN_RATTLE_GUARD` | Set to `0` to disable `PreToolUse` anti-cheating guard. |
| `OPEN_RATTLE_ENSURES` | Set to `0` to disable `Stop` hook `ensures` checks. |
| `OPEN_RATTLE_BYPASS` | Set to `1` for an explicit one-shot bypass. |
| `OPEN_RATTLE_STATE_DIR` | Override session mode & circuit-breaker state directory. |
| `OPEN_RATTLE_QUIET_STARTUP` | Truthy value (`1`/`true`/`yes`/`on`) silences startup notices. |
| `OPEN_RATTLE_HIDE_STATUS` | Truthy value (`1`/`true`/`yes`/`on`) hides the statusline badge. |

Precedence: session override (`/open-rattle <mode>`) → `OPEN_RATTLE_DEFAULT_MODE` → `~/.config/open-rattle/config.json` → `full`.

</details>

<details>
<summary>Maintainer workflow &amp; legacy v0.1.0 (Rust binary)</summary>

Zero runtime dependencies. All 7 editor rules, 25+ manifests, OpenClaw skills, doc links, and pinned versions stay in sync from SSOT:

```sh
npm run sync        # Regenerate derived rule copies, mirrors & OpenClaw skills
npm run check       # check:rules, check:versions, check:manifests, check:docs & selftest
npm run check:docs  # Verify relative file links and heading anchors
npm test            # Run Node and Pi extension test suites
npm run bump        # Bump pinned version across .version-bump.json targets
```

The legacy single-binary Rust implementation remains preserved on git tag [`v0.1.0`](https://github.com/jjongguet/open-rattle/tree/v0.1.0).

</details>

---

**Docs:** [Install Guide](./INSTALL.md) · [Agent Portability Matrix](./docs/agent-portability.md) · [Examples](./examples/README.md) · [Threat Model](./docs/threat-model.md) · [Changelog](./CHANGELOG.md) · [Contributing](./.github/CONTRIBUTING.md) · [Security](./.github/SECURITY.md)

**Acknowledgments:**
- **[`anthropics/rattle`](https://github.com/anthropics/rattle)** — contract philosophy (`requires`/`ensures`/`invariant`), small TCB, open-goal verification, and explicit axioms.
- **[`DietrichGebert/ponytail`](https://github.com/DietrichGebert/ponytail)** — zero-binary multi-agent distribution and Windows/UTF-8 hook lessons.
- **[`obra/superpowers`](https://github.com/obra/superpowers)** — anti-rationalization defense, cache-stable adapters, and Hermes/Pi/Muse patterns.
- **[`JuliusBrussee/caveman`](https://github.com/JuliusBrussee/caveman)** — zero-drift SSOT governance and doc-link hygiene.

**License:** Apache-2.0 — see [LICENSE](./LICENSE) and [CODE_OF_CONDUCT.md](./.github/CODE_OF_CONDUCT.md).
<sub>Independent open-source project; not affiliated with, sponsored by, or endorsed by Anthropic.</sub>
