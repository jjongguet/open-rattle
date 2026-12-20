# yourrattle

Drop-in deterministic `requires`/`ensures` contract gate for AI coding agents — shipped as a single Rust binary.

> **Disclaimer:** `yourrattle` is an independent open-source project (Apache-2.0) inspired by Anthropic's Rattle (`requires`/`ensures` contract thinking) and Ponytail's zero-friction multi-agent distribution UX. **It is not affiliated with, sponsored by, or endorsed by Anthropic.**

[한국어 문서 (README.ko.md)](./README.ko.md)

## Why `yourrattle`?

| Dimension | Anthropic Rattle | Ponytail | `yourrattle` |
| --- | --- | --- | --- |
| Primary goal | Dependently-typed systems language with compile-time proofs | Token-lean coding discipline & skill pack | Runtime deterministic `requires`/`ensures` hook gate |
| Runtime | Compiler + proof assistant | Node.js hooks + prompts/skills | **Single Rust binary** (`<6 MB`, `<10 ms` hook latency) |
| Enforcement | Compile-time proof checker | Prompt & skill guidance | **Hard shell/file/stop-hook enforcement** + circuit breaker |
| Agent coverage | Skills/docs | Primarily Claude Code plugin ecosystem | **9 native hook adapters** + `wrap` for any CLI agent |
| Existing config safety | N/A | Plugin install | **100% preserves** sibling handlers & unrelated keys |
| License | Research preview | Open source | Apache-2.0 |

## 10-Second Install

```sh
# macOS (arm64/x64) & Linux (x64/arm64) with SHA-256 verification
curl -fsSL https://raw.githubusercontent.com/jjongguet/yourrattle/main/install.sh | sh

# Or build from source
cargo install --git https://github.com/jjongguet/yourrattle

# Initialize & wire hooks in your repo
yourrattle init --mode standard
yourrattle install --agent auto --scope project
yourrattle doctor
```

### Claude Code Plugin Marketplace

```text
/plugin marketplace add jjongguet/yourrattle
/plugin install yourrattle@yourrattle-plugins
```

## Supported Agents (9 Native + Universal `wrap`)

| Agent | Flag | Project Path | Global Path | Enforcement |
| --- | --- | --- | --- | --- |
| Claude Code | `claude` | `.claude/settings.json` | `~/.claude/settings.json` | `PreToolUse` (`hookSpecificOutput` deny) / `Stop` (`block`) |
| OpenAI Codex CLI | `codex` | `.codex/hooks.json` | `~/.codex/hooks.json` | `PreToolUse` (`stderr` + exit `2`) / `Stop` (`block`) |
| Antigravity (`agy`) | `agy` | `.agents/hooks.json` | `~/.gemini/config/hooks.json` | `PreToolUse` (`decision: deny`) / `Stop` (`continue`) |
| OpenCode | `opencode` | `.opencode/plugins/yourrattle.ts` | `~/.config/opencode/plugins/yourrattle.ts` | TS bridge (`tool.execute.before` / `session.idle`) |
| Oh-My-OpenCode (`OmO`) | `omo` | `.opencode/plugins/yourrattle-omo.ts` | `~/.config/opencode/plugins/yourrattle-omo.ts` | TS bridge (`--exit-on-deny`) |
| Cursor | `cursor` | `.cursor/hooks.json` | `~/.cursor/hooks.json` | `beforeShellExecution` (`permission: deny`) / `stop` (`followup_message`) |
| Gemini CLI | `gemini` | `.gemini/settings.json` | `~/.gemini/settings.json` | `BeforeTool` / `AfterAgent` (`decision: deny|allow`) |
| Gajae Code (`gjc`) | `gjc` | `.gjc/hooks.json` | `~/.gjc/hooks.json` | `PreToolUse` / `Stop` (`--exit-on-deny`) |
| Universal | `universal` | `.rattle/hooks.json` | `~/.config/yourrattle/hooks.json` | Standard JSON + `--exit-on-deny` |

Hookless agents (DeepSeek CLI, Aider, Windsurf, Cline, etc.) work out of the box with `yourrattle wrap -- <command...>` plus [`skills/yourrattle/SKILL.md`](./skills/yourrattle/SKILL.md).

## `rattle.toml` Example

`yourrattle init` auto-detects `Cargo.toml`, `package.json`, `pyproject.toml`, and `go.mod`:

```toml
mode = "standard" # lite | standard | strict | off

[requires]
worktree_only = true
protected_branches = ["main", "master"]
protected_paths = [".env", ".env.*", "**/*.pem", "**/*.key"]
forbid = ["terraform destroy", "kubectl delete namespace"]

[circuit_breaker]
max_consecutive_blocks = 3
total_ensures_budget_secs = 20

[[ensures]]
name = "cargo-test"
cmd = "cargo test"
expect_exit = 0
timeout_secs = 15
```

### Enforcement Modes

- **`lite`**: Blocks destructive commands, protected paths, and custom `forbid` rules; re-runs `[[ensures]]`.
- **`standard`** *(default)*: Adds `worktree_only`, dirty-worktree completion checks, and promise-without-action detection.
- **`strict`**: Enforces `worktree_only` and dirty-worktree guards unconditionally.
- **`off`**: Temporarily disables all gates.
- One-shot emergency bypass: `YOURRATTLE_BYPASS=1`.

### Contract File (`.rattle/contract.json`)

Optional per-task contract file checked alongside `rattle.toml`:

```json
{
  "issue": "FEAT-42",
  "status": "done",
  "ensures": [
    {
      "name": "smoke",
      "cmd": "echo ready",
      "expect_exit": 0,
      "expect_stdout_eq": "ready",
      "timeout_secs": 5
    }
  ]
}
```

- `status: "open"` blocks stop until updated.
- `status: "done"` or `"closed"` **still re-runs all `ensures` rules**.
- `status: "blocked"` exempts the turn immediately.

## Commands (9 Subcommands)

- `yourrattle init [--mode lite|standard|strict] [--force]`
- `yourrattle install [--agent <list>|auto|all] [--scope project|global] [--binary <path>]`
- `yourrattle uninstall [--agent <list>|all] [--scope project|global]`
- `yourrattle doctor [--json]`
- `yourrattle mode [lite|standard|strict|off]`
- `yourrattle check [--json]`
- `yourrattle stats [--json]`
- `yourrattle hook <agent> <pre-tool|stop> [--exit-on-deny]`
- `yourrattle wrap -- <command...>`

## Scoreboard (`yourrattle stats`)

```text
yourrattle stats
────────────────
Total evaluations : 142
Allowed           : 131
Blocked / Denied  : 11 (7.7%)
Latency (ms)      : avg 2.41 | p50 1.98 | p95 4.82

By agent:
  claude       84
  codex        36
  agy          22

By event:
  pre-tool     108
  stop         34

Top blocking rules:
  worktree_only                5
  no_forbidden_command         3
  block_rattle_ensures         2
  block_promise_without_action 1
```

## License

Apache-2.0 — see [LICENSE](./LICENSE).
