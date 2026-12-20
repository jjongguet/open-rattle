---
description: "Read-only: extract the explicit verdict.axioms and threat-model ledger for a diff or repository."
---

Extract the explicit `verdict.axioms` and threat-model ledger for the target.

Target: $ARGUMENTS
(If empty, inspect uncommitted diff if present, otherwise the repository surface.)

READ-ONLY: Do NOT edit, create, or delete any files.

Inventory concrete, code-grounded assumptions across:
1. External APIs & network services (schemas, rate limits, TLS, retries, timeouts, idempotency, outages).
2. FFI, subprocesses & shell boundaries (PATH, exit codes, output parsing, escaping/injection, unsafe/native code).
3. Filesystem, OS & environment (paths, symlinks, permissions, locking/atomicity, temp dirs, clock/timezone, env vars, platform differences).
4. Auth, secrets & crypto (tokens, sessions, authorization checks, key handling, randomness, hashing/signing).
5. Third-party dependencies & runtime (pinned vs floating versions, serialization, DB isolation/transactions, runtime guarantees).
6. Unverified boundary contracts (JSON/TOML configs, user input validation gaps, inter-module assumptions).

Present:
- Trust boundary summary (trusted pure core vs untrusted boundary).
- Axiom ledger table (`# | Category | Axiom | Location | Risk | Recommended check`).
- Top 1-3 highest-risk unverified assumptions whose failure would void core guarantees.

End with the 3-line Verdict (`Verified:`, `Open goals:`, `Axioms:`).
