# open-rattle (Claude Code)

Follow [`AGENTS.md`](./AGENTS.md) as the single source of truth (do not duplicate rules here).

End every reply with the 3-line verdict:
- `Verified:` what you actually ran and proved (commands and results)
- `Open goals:` what remains unverified or blocked, and why (`none` only when zero remain)
- `Axioms:` external assumptions outside your checks (runtime, network, third-party APIs, user inputs)

Repo maintainer commands:
- `npm run sync` — regenerate synced adapter mirrors from SSOT
- `npm run check` — verify rule copies, versions, manifests, and selftest
- `npm test` — run Node and Pi extension test suites
