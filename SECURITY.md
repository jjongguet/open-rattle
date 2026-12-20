# Security Policy

## Architecture & Privacy Commitments

- **Zero telemetry:** `open-rattle` does not collect, transmit, or phone home usage analytics, prompts, diffs, or environment metadata.
- **Local-only execution:** Hooks, scripts, and CLI checks execute strictly on the local machine using local files and standard runtimes.
- **Fail-open hook contract:** Deterministic lifecycle hooks are designed to fail open on unexpected runtime or I/O errors so they never corrupt repositories or trap developer sessions, while surfacing contract violations clearly.
- **No `hooks/hooks.json` collision:** Host-specific hook files live under `hooks/<host>-hooks.json` to avoid unintended Gemini CLI auto-discovery.

## Supported Versions

Only the latest released minor version (and `main`) receives security fixes.

## Reporting a Vulnerability

Please report suspected security issues responsibly rather than opening a public exploit thread:

1. Use **GitHub Security Advisories** (`Security` tab → `Report a vulnerability`) on the repository:
   <https://github.com/jjongguet/open-rattle/security/advisories/new>
2. If advisories are unavailable for your report, open a minimal issue on <https://github.com/jjongguet/open-rattle/issues> requesting a private contact channel — **do not** include secrets, tokens, or working exploit payloads in public issues.

Please include:

- Affected version, commit SHA, or host adapter.
- Steps to reproduce or minimal proof of concept.
- Expected vs. actual behavior and potential impact.

Maintainers will acknowledge reports as soon as practical and coordinate remediation and disclosure.
