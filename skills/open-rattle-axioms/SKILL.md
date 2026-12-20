---
name: open-rattle-axioms
description: Extract the explicit verdict.axioms and threat-model ledger for a diff or repository covering external APIs, FFI/subprocesses, filesystem/OS/env, auth/crypto, dependencies, and unverified boundary contracts. Read-only.
argument-hint: "[diff|branch|path — default: current repo or uncommitted diff]"
---

# /open-rattle-axioms — Extract Axioms & Threat-Model Ledger

Build the explicit `verdict.axioms` and trust-boundary ledger for `$ARGUMENTS` (default: uncommitted diff if present, otherwise the repository surface).

> **Read-only:** Do NOT edit, create, or delete files. Only inspect source, manifests, configs, and diffs.

## Rationale

In contract-first verification, one false axiom at the boundary voids every guarantee proved inside the core. Make every unverified external assumption visible, ranked by blast radius, and paired with a recommended check.

## Categories to Inventory

1. **External APIs & network services:** HTTP/gRPC endpoints, webhooks, rate limits, response schemas, TLS, retries, timeouts, idempotency, outage behavior.
2. **FFI, subprocesses & shell boundaries:** spawned binaries, PATH resolution, exit codes, stdout/stderr parsing, argument escaping/injection, native libraries, unsafe blocks.
3. **Filesystem, OS & environment:** path canonicalization, symlinks, permissions, atomicity/locking, temp dirs, line endings, locale, clock/timezone, env vars, platform differences.
4. **Auth, secrets & crypto:** token verification, session lifecycle, permission checks, key storage, randomness, constant-time comparisons, hashing/signing algorithms.
5. **Third-party dependencies & runtime:** pinned vs floating versions, transitive runtime guarantees, serialization libraries, DB driver isolation/transactions, Node/Python/Rust runtime versions.
6. **Unverified boundary contracts:** caller-supplied config/JSON/TOML, user inputs lacking schema validation, cross-service schemas, undocumented invariants assumed between modules.

## Output Format

```text
## Axioms & Threat-Model Ledger: <target>

### Trust boundary summary
- Trusted core: <pure/verified modules>
- Untrusted boundary: <external inputs, I/O, processes, third-party code>

### Axiom Ledger
| # | Category | Axiom (assumed true) | Location | Risk | Recommended check |
| --- | --- | --- | --- | --- | --- |
| A1 | External API | <specific assumption> | `file:line` | High/Med/Low | <contract test / timeout / schema check> |

### Highest-risk unverified assumptions
- <top 1–3 axioms whose failure would void core guarantees>

Verified: <files/manifests/diffs scanned>
Open goals: <boundary checks or threat-model validations not yet executed>
Axioms: <compact comma-separated summary of A1..An>
```

Keep entries concrete and grounded in actual code locations — omit boilerplate categories that have no evidence in the target.
