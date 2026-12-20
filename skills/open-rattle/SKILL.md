---
name: open-rattle
description: Deterministic requires/ensures contract gate workflow using the open-rattle Rust CLI. Use when configuring rattle.toml, writing .rattle/contract.json, running open-rattle check, or wrapping hookless coding agents.
---

# open-rattle

`open-rattle` enforces deterministic `requires` (pre-tool) and `ensures` (post-turn) contracts with a single zero-runtime Rust binary.

## Quick Workflow

1. **Initialize a project config** (auto-detects Rust, Node.js, Python, Go):
   ```sh
   open-rattle init --mode standard
   ```
2. **Install hooks** for your coding agent(s):
   ```sh
   open-rattle install --agent auto --scope project
   ```
   Supported agents: `claude`, `codex`, `agy`, `opencode`, `omo`, `cursor`, `gemini`, `gjc`, `universal`.
3. **Verify configuration**:
   ```sh
   open-rattle doctor
   open-rattle check
   ```
4. **Wrap hookless agents** (DeepSeek CLI, Aider, Windsurf, Cline, etc.):
   ```sh
   open-rattle wrap -- aider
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

- `open-rattle mode lite` — destructive command & protected path guards + `[[ensures]]` only.
- `open-rattle mode standard` — adds `worktree_only`, dirty worktree guard, and promise-without-action detection.
- `open-rattle mode strict` — unconditionally enforces `worktree_only` and dirty worktree checks.
- `open-rattle mode off` — disables all gates temporarily.
- One-shot emergency bypass: `OPEN_RATTLE_BYPASS=1`.
