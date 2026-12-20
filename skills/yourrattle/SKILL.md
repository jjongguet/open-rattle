---
name: yourrattle
description: Deterministic requires/ensures contract gate workflow using the yourrattle Rust CLI. Use when configuring rattle.toml, writing .rattle/contract.json, running yourrattle check, or wrapping hookless coding agents.
---

# yourrattle

`yourrattle` enforces deterministic `requires` (pre-tool) and `ensures` (post-turn) contracts with a single zero-runtime Rust binary.

## Quick Workflow

1. **Initialize a project config** (auto-detects Rust, Node.js, Python, Go):
   ```sh
   yourrattle init --mode standard
   ```
2. **Install hooks** for your coding agent(s):
   ```sh
   yourrattle install --agent auto --scope project
   ```
   Supported agents: `claude`, `codex`, `agy`, `opencode`, `omo`, `cursor`, `gemini`, `gjc`, `universal`.
3. **Verify configuration**:
   ```sh
   yourrattle doctor
   yourrattle check
   ```
4. **Wrap hookless agents** (DeepSeek CLI, Aider, Windsurf, Cline, etc.):
   ```sh
   yourrattle wrap -- aider
   ```

## Contract Rules

- **`requires` (pre-tool)**:
  - Blocks fatal `rm -r` targeting `/`, `~`, or `$HOME`, force pushes to protected branches, and `gh pr merge --admin`.
  - Blocks writes to protected paths (`.env`, `.env.*`, `**/*.pem`, `**/*.key`).
  - Blocks direct edits or commits on protected branches (`main`/`master`) in the primary checkout when `worktree_only = true`. Use an isolated worktree:
    ```sh
    git worktree add -b feat/<name> .worktrees/<name>
    ```
  - Custom regex `forbid` rules ignore non-executing text payloads (`echo`, `rg`, `grep`, commit messages, PR bodies, heredocs).
- **`ensures` (stop / check)**:
  - Re-executes every `[[ensures]]` command from `rattle.toml` and any `ensures` list in `.rattle/contract.json`.
  - `status: "done"` or `"closed"` still re-executes `ensures`; only `status: "blocked"` exempts the turn.
  - In `standard` and `strict` modes, dirty worktrees on completion claims and promise-without-action replies are blocked until resolved.
  - Circuit breaker prevents infinite loops (default: 3 consecutive blocks or duplicate message hash 2x).

## Modes & Bypass

- `yourrattle mode lite` — destructive command & protected path guards + `[[ensures]]` only.
- `yourrattle mode standard` — adds `worktree_only`, dirty worktree guard, and promise-without-action detection.
- `yourrattle mode strict` — unconditionally enforces `worktree_only` and dirty worktree checks.
- `yourrattle mode off` — disables all gates temporarily.
- One-shot emergency bypass: `YOURRATTLE_BYPASS=1`.
