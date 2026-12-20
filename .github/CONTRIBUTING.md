# Contributing to open-rattle

Thank you for contributing to **open-rattle**.

## Single Source of Truth (SSOT)

Edit only the canonical source files — **never hand-edit generated copies**:

- **`AGENTS.md`** — canonical instructions and anti-cheating invariants (generates all 7 rule copies under `.cursor/`, `.windsurf/`, `.clinerules/`, `.agents/`, `.qoder/`, `.github/`, and `.kiro/`).
- **`skills/*/SKILL.md`** — canonical skill definitions (generates `.openclaw/skills/*/SKILL.md`).
- **`plugin.yaml`** — canonical Hermes/plugin manifest (mirrored verbatim to `.hermes-plugin/plugin.yaml`).

After editing any canonical source file, regenerate derived adapters with:

```bash
npm run sync
```

## Verification Loop

Before opening a pull request, run the full check and test suite:

```bash
npm run check
npm test
python -m unittest discover -s tests -p "test_*.py" -v
```

(`python3` may be used locally on macOS/Linux; CI uses `python` for cross-platform Windows compatibility.)

## Versioning Policy

- **Do not bump versions in feature or fix PRs.** All versioned manifests listed in `.version-bump.json` must remain pinned to the same `X.Y.Z` semver.
- Version bumps are performed exclusively by maintainers via:

  ```bash
  node scripts/bump-version.js <X.Y.Z> --dry-run
  node scripts/bump-version.js <X.Y.Z>
  ```

  Do not tag or publish until `npm run check && npm test` passes cleanly.

## Contract-First PR Expectations

Follow `open-rattle` principles in your PR description:

- State what changed and the contract (`requires`, `ensures`, `invariant`).
- Never weaken an `ensures` clause, loosen a test assertion, or add skips/suppressions to get green.
- End your PR summary with `Verified:`, `Open goals:`, and `Axioms:`.
