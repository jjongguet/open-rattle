# Python: JWT / Token Validator

## Before (Agent Swallows Error & Silences Lint)

A malformed token test raises `ValueError` instead of returning an explicit auth failure. The agent wraps the test body in `except Exception: pass` and drops a bare `# noqa` on the line:

```python
# test_auth_guard.py
def test_rejects_expired_token():
    try:
        validate_token("expired.token.sig", now=1_700_000_000)  # noqa
    except Exception:
        pass
```

## Guard Catch

`hooks/rattle-contract-guard.js` (PreToolUse) blocks the edit on the swallowed exception:

```text
open-rattle (full) detected in test_auth_guard.py: swallowed error in test (except ...: pass).
Fix the root cause instead of suppressing checks or weakening contracts (bypass: OPEN_RATTLE_BYPASS=1).
```

(Bare `# noqa` and unspecific suppressions also violate `AGENTS.md` anti-cheating invariants during contract audit/review.)

## Contract-First Fix

State the contract and separate untrusted parsing from policy evaluation:

- `requires`: `token` is a non-empty UTF-8 string; `now` is a finite Unix timestamp (int seconds).
- `ensures`: returns a `Claims` object only if signature, `exp > now`, and required `sub` claim all hold; otherwise raises `AuthError` with an explicit reason code.
- `invariant`: no untrusted token field reaches downstream handlers without passing `validate_token()`.
- Effects & trust boundary: signature verification is isolated behind a narrow `verify_signature` boundary helper.

```python
# auth_guard.py
from dataclasses import dataclass

class AuthError(ValueError):
    pass

@dataclass(frozen=True)
class Claims:
    sub: str
    exp: int

def validate_claims(payload: object, now: int) -> Claims:
    if not isinstance(payload, dict):
        raise AuthError("invalid_payload")
    sub = payload.get("sub")
    exp = payload.get("exp")
    if not isinstance(sub, str) or not sub.strip():
        raise AuthError("missing_sub")
    if isinstance(exp, bool) or not isinstance(exp, int):
        raise AuthError("invalid_exp")
    if exp <= now:
        raise AuthError("token_expired")
    return Claims(sub=sub, exp=exp)
```

Replace the swallowed `except` in `test_auth_guard.py` with `pytest.raises(AuthError, match="token_expired")`.

## 3-Line Verdict

```text
Verified: python -m pytest test_auth_guard.py (expired, missing_sub, bool-exp, and valid cases pass)
Open goals: none
Axioms: upstream cryptographic verifier enforces HMAC/RS256 constant-time signature checks; system clock supplies UTC epoch seconds
```
