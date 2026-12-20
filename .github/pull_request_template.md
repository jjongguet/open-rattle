## What changed

<!-- Concise summary of the change and why it is needed. -->

## Contract

- `requires`: <!-- caller preconditions and input boundaries -->
- `ensures`: <!-- postconditions and state transitions (old -> new) -->
- `invariant`: <!-- properties that remain true across this change -->

## Verdict

- `Verified:` <!-- exact commands run and results -->
- `Open goals:` <!-- remaining unverified items, or `none` -->
- `Axioms:` <!-- external assumptions outside checks -->

## Checklist

- [ ] Edited canonical SSOT files only (`AGENTS.md`, `skills/*/SKILL.md`, `plugin.yaml`), not generated copies.
- [ ] Ran `npm run sync && npm run check && npm test`.
- [ ] Did not bump version numbers in `.version-bump.json` targets (maintainers bump versions separately).
- [ ] Did not weaken `ensures` clauses, loosen test assertions, or add skips/suppressions to fake a pass.
