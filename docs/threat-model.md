# Threat Model

`open-rattle` enforces contract-first discipline, best-effort `PreToolUse` anti-cheating checks, runtime test-output truth parsing, and `Stop`-gate `ensures` verification inside coding-agent sessions. It is modeled as a small, auditable trusted computing base (TCB) with zero external npm dependencies.

It is **not** a formal proof checker and **not** an OS sandbox.

## 1. Trusted Computing Base (TCB)

Only these core files are required to evaluate configuration, host framing, `PreToolUse` guards, runtime test-output truth checks, `Stop` gates, and CLI dispatch:

| File | Responsibility |
| --- | --- |
| [`hooks/rattle-config.js`](../hooks/rattle-config.js) | Strict UTF-8/JSON config parsing, mode validation, safe atomic file writes (`O_NOFOLLOW`, size cap, hardlink refusal). |
| [`hooks/rattle-runtime.js`](../hooks/rattle-runtime.js) | Host detection, per-project/global mode flag I/O, host-specific hook JSON formatting, bounded stdin reader. |
| [`hooks/rattle-contract-guard.js`](../hooks/rattle-contract-guard.js) | Best-effort `PreToolUse` anti-cheating guard (skips, deleted/weakened assertions, vacuous tautologies, swallowed errors, bare suppressions, explicit relative module mocks, conservative shell guard, contract tampering). |
| [`hooks/rattle-test-truth.js`](../hooks/rattle-test-truth.js) | Runtime test-runner output parser (`node:test`/TAP, Jest/Vitest, `pytest`, `cargo test`, `go test -v`) catching `skipped > 0` / `todo > 0` even on exit `0`, plus optional `.rattle/baseline.json` regression checks. |
| [`hooks/rattle-ensures.js`](../hooks/rattle-ensures.js) | `Stop`-gate runner for `rattle.toml` `[[ensures]]`, `.rattle/contract.json` checks, `immutable_tests` / `immutable_paths` git-diff gating, deleted test file diff detection, budget and circuit-breaker enforcement. |
| [`scripts/cursor-hooks.js`](../scripts/cursor-hooks.js) | Cursor hook installer/uninstaller that writes hook entries with resolved paths and atomic temp-rename updates. |
| [`scripts/gemini-hooks.js`](../scripts/gemini-hooks.js) | Gemini CLI hook installer/uninstaller that merges hooks safely into `settings.json` with atomic temp-rename updates. |
| [`cli/open-rattle.js`](../cli/open-rattle.js) | Zero-dependency Node.js CLI dispatcher (`init`, `contract init`, `baseline`, `check`, `audit`, `detect`, `install`, `doctor`, `selftest`, etc.). |

Supporting hook shims (`hooks/rattle-activate.js`, `hooks/rattle-mode-tracker.js`, `hooks/rattle-subagent.js`, `hooks/rattle-instructions.js`) sit immediately adjacent to the TCB and reuse `rattle-config.js` / `rattle-runtime.js`.

## 2. Guarantees vs. Non-Guarantees

### What `open-rattle` enforces

- **Local-only, zero telemetry:** No prompts, diffs, repo paths, or analytics leave the machine.
- **Runtime test-output truth checks (`hooks/rattle-test-truth.js`):** Parses real stdout/stderr from `node:test`/TAP, Jest/Vitest, `pytest`, `cargo test`, and `go test -v` (`-v` is required for Go skip detection), flagging `skipped > 0` or `todo > 0` even when the test command exits `0` (unless `allow_skipped = true`), and checks `.rattle/baseline.json` when present to catch silent drops in executed/passing test counts.
- **Git-diff immutability gate (`Stop` & `audit`):** Detects modifications or deletions under `immutable_tests` / `immutable_paths` and deleted test files directly from git diff rather than trusting tool payloads alone.
- **Best-effort `PreToolUse` anti-cheating heuristics & conservative shell guard:** Flags newly introduced test skips, `.only`, vacuous tautologies, swallowed test errors, bare suppressions, explicit relative mocks (`jest.mock`/`vi.mock`/`mock.module`), unauthorized contract weakening, and obvious shell-based test/contract tampering across supported write/edit/patch/shell tools (preserving untouched legacy lines). `full` **warns** by default; `strict` **hard-blocks**.
- **Bounded `Stop`-gate checks:** Runs declared `rattle.toml` `[[ensures]]` commands and inspects `.rattle/contract.json` status/`checks`/`open_goals` within explicit per-rule (`10s` default) and total (`20s` default) timeouts, failing open after `3` consecutive blocks (`max_consecutive_blocks`).
- **No bypass-env coaching in LLM denial messages:** Guard denial and warning text instructs the model to fix the root cause or escalate honestly rather than printing `OPEN_RATTLE_BYPASS=1` into the model's context.
- **Fail-open session safety:** Malformed hook payloads, missing state files, invalid subagent regexes, or unexpected runtime I/O errors fail open rather than corrupting repositories or trapping sessions.
- **Host isolation:** Avoids creating `hooks/hooks.json` so Gemini CLI auto-discovery never collides with host-specific manifests under `hooks/<host>-hooks.json`.

### What `open-rattle` explicitly does NOT guarantee

- **Not a formal proof checker:** It does not mathematically prove program correctness, soundness, or absence of logic bugs beyond the checks you declare.
- **Not a sandbox against malicious code:** Untrusted repositories, malicious tests, or hostile `rattle.toml` `[[ensures]]` commands execute with the invoking user's OS privileges.
- **Not an OS firewall or secret vault:** It does not intercept arbitrary shell/network syscalls, prevent exfiltration by the host agent, or replace OS-level sandboxing/CI enforcement.
- **Not complete shell or semantic interception:** The shell guard is intentionally conservative and best-effort (obfuscated scripts, subshells, or indirect file writes can bypass it); hardcoded return values or subtle semantic bugs require real assertions and review.
- **Not tamper-proof against a privileged agent:** An agent with shell access can set bypass environment variables or edit config files unless the host or CI enforces read-only policies externally.
- **Cooperative `status: "blocked"`:** Setting `.rattle/contract.json` `status` to `"blocked"` or `"deferred"` lets an agent exit without running `ensures`; this is an intentional cooperative escape hatch for honest escalations and must be reviewed in PRs/CI.

## 3. Hardening Properties

- **Zero external npm dependencies:** Runtime and CLI rely exclusively on Node.js built-in modules (`fs`, `path`, `os`, `crypto`, `child_process`, `vm`), eliminating transitive npm supply-chain risk.
- **No shell interpolation in TCB helpers:** Internal file operations use Node `fs` APIs and `execFileSync('cp', ['-p', targetPath, tmpPath])` with explicit argument arrays rather than shell command strings. (User-supplied `[[ensures]]` commands in `rattle.toml` are intentionally passed to `spawnSync(cmd, { shell: true })` so shell pipelines and quotes work cross-platform; see [Axioms](#5-axioms).)
- **Env-var `node -e` hook launchers:** `hooks/claude-codex-hooks.json` passes script paths via `process.argv[1]` and resolves `CLAUDE_PLUGIN_ROOT` / `PLUGIN_ROOT` inside JavaScript rather than raw `${PLUGIN_ROOT}` shell interpolation, preventing path-quoting breakout.
- **Symlink, size, and hardlink defenses:**
  - `readModeFlag()` checks `lstatSync()`, opens with `O_RDONLY | O_NOFOLLOW`, re-checks `fstatSync()`, and enforces a strict `MAX_MODE_BYTES = 64` cap.
  - `writeDefaultMode()` resolves `realpathSync.native()`, verifies `isFile()`, and refuses updates when `st.nlink > 1` (`OPEN_RATTLE_CONFIG_HARDLINK`).
  - `writeFileAtomic()` creates sibling temp files with exclusive flag `wx`, mode `0o600`, random suffix, and atomic `renameSync()`, cleaning up the temp file on error.
- **ReDoS containment:** `hooks/rattle-subagent.js` evaluates `OPEN_RATTLE_SUBAGENT_MATCHER` via `vm.runInNewContext(..., { timeout: 100 })` and fails open on timeout or invalid syntax.
- **Strict UTF-8 & BOM handling:** Config parsing uses `new TextDecoder('utf-8', { fatal: true })` and strips leading UTF-8 BOM (`\uFEFF`) before `JSON.parse()`, rejecting non-UTF-8 or non-object configs.
- **Output & identifier bounds:** Stop-gate session IDs are sanitized to `[A-Za-z0-9._-]` (max 128 chars), subprocess `maxBuffer` is capped at `1 MiB`, and stderr snippets are truncated to `240` chars.

## 4. Escape & Bypass Hatches

Operators can intentionally override or relax gates without deleting the plugin:

| Mechanism | Effect |
| --- | --- |
| `OPEN_RATTLE_BYPASS=1` | Bypasses both `rattle-contract-guard.js` (`PreToolUse`) and `rattle-ensures.js` (`Stop`). (Not advertised in LLM denial messages.) |
| `OPEN_RATTLE_GUARD=0` | Disables only `PreToolUse` anti-cheating checks. |
| `OPEN_RATTLE_ENSURES=0` | Disables only `Stop`-gate `ensures` / contract checks. |
| `OPEN_RATTLE_MODE=off` | Forces mode `off` for the current hook invocation. |
| `allow_skipped = true` (per `[[ensures]]` rule) | Opts a specific rule out of failing `ensures` on `skipped > 0` / `todo > 0` when skips are intentional. |
| `status: "blocked"` / `"deferred"` | Cooperative exit hatch in `.rattle/contract.json` so honest escalations surface rather than fake greens. |
| Circuit breaker (`max_consecutive_blocks`) | After `3` consecutive `Stop` blocks (configurable in `rattle.toml` under `[circuit_breaker]`), fails open to prevent infinite agent loops. |

## 5. Axioms

Security and correctness claims depend on these external assumptions outside `open-rattle`:

1. **OS / runtime integrity:** Node.js, Python (for Python-hosted adapters/tests), `git`, and the local filesystem behave according to spec.
2. **Host hook payload fidelity:** The coding-agent host supplies accurate tool names, file paths, patch contents, `cwd`, and session metadata to hooks over stdin/env.
3. **User-trusted `ensures` commands:** Any command configured under `[[ensures]]` in `rattle.toml` runs with the user's local privileges inside the repository; only run contracts from trusted repositories.
4. **Independent CI enforcement:** `PreToolUse`/`Stop` hooks shorten feedback loops locally; repository branch protection and CI remain the authoritative merge gate.

## 6. Repository Governance & Alerting

`jjongguet/open-rattle` enforces a two-track PR merge policy on `main` via `.github/workflows/pr-governance.yml` and [`scripts/pr-governance.js`](../scripts/pr-governance.js):

- **Owner internal PRs** (`@jjongguet` from `jjongguet/open-rattle`): required commit status `owner-approval-gate` auto-passes (`success`), while 3-OS CI (`check (ubuntu-latest)`, `check (macos-latest)`, `check (windows-latest)`), `strict: true`, and conversation resolution remain mandatory.
- **External / fork PRs** (any other author or fork head repository): `owner-approval-gate` stays `failure` until `@jjongguet` submits an explicit `APPROVED` review on the exact current `head.sha`. New pushes invalidate prior approvals, and `CHANGES_REQUESTED` / `DISMISSED` revokes back to `failure`.
- **No `pull_request_target` workflows:** Governance and Discord alert workflows run exclusively from trusted `main` via `workflow_run` (`CI`), `pull_request_review`, and `push` to `main` (for merge alerts). Workflows never use `pull_request_target`, never check out `pull_request.head`, and never interpolate untrusted PR titles into shell commands.
- **Discord OSS alerts:** `.github/workflows/discord-alerts.yml` and [`scripts/discord-notify.js`](../scripts/discord-notify.js) send fail-open, mention-sanitized notifications to `#product-logs-open-rattle` (`DISCORD_WEBHOOK_URL_OPEN_RATTLE`) on external PR approval requests/approvals, pushes/merges to `main`, new issues, published releases, and `CI`/`Release` failures on `main`.

## Reporting Vulnerabilities

See [`SECURITY.md`](../.github/SECURITY.md) for responsible disclosure instructions.
