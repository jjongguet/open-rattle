---
name: Feature Request
about: Propose a focused improvement aligned with open-rattle's contract-first philosophy
title: "feat: "
labels: enhancement
assignees: ""
---

## Problem Statement

Describe the concrete failure mode or workflow gap this solves.

## Rattle Philosophy Fit

How does this strengthen contract-first engineering (`requires` / `ensures` / `invariant`), shrink the trusted core, or close open goals without adding bloat?

## Contract Impact

- **`requires`:** (new preconditions or input boundaries)
- **`ensures`:** (new guaranteed postconditions / state transitions)
- **`invariant`:** (properties that must stay true across edits/hosts)
- **Compatibility / bypass impact:** (does this affect existing hooks, modes, or escape hatches?)

## Minimal Scope

Describe the smallest change (files, tests, or `selftest` scenarios) needed to deliver this cleanly.

## Alternatives Considered

List simpler options considered and why they were rejected.
