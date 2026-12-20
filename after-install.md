# Post-install: open-rattle v0.3.0 on Hermes Agent

Enable the plugin after installation:

```bash
hermes plugins enable open-rattle
```

`open-rattle` runs its pure Python stdlib `pre_tool_call` guard (best-effort; warns in `full`, hard-blocks in `strict`) and `pre_verify` stop/verification gate without Node.js. It is **not** a formal proof checker and **not** a sandbox.

## Shared-gateway slash access

When Hermes runs behind a shared gateway (messaging bots, multi-user relays), slash-command rewrites (`/open-rattle-*`) check caller authorization before expanding skill prompts. Unauthorized callers (`event.authorized === false`, `user.authorized === false`, or `ctx.check_slash_access(event)` returning `False`) are ignored without rewriting.

## Commands

| Command | Purpose |
| --- | --- |
| `/open-rattle` | Switch or inspect mode (`lite\|full\|strict\|off\|status\|default <mode>`) |
| `/open-rattle-spec` | Draft `requires`/`ensures`/`invariants`, trust boundary, axioms, and open goals before editing |
| `/open-rattle-verify` | Run real verification checks to close open goals and emit the 3-line Verdict |
| `/open-rattle-audit` | Adversarial read-only audit for weakened contracts, cheating tests, and hidden axioms |
| `/open-rattle-axioms` | Extract the explicit trust boundary and `verdict.axioms` list |
| `/open-rattle-help` | Quick reference for modes, commands, contracts, hooks, CLI, and `OPEN_RATTLE_*` env vars |
