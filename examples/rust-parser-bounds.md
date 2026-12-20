# Rust: Length-Prefixed Frame Parser

## Before (Agent Ignores Failing Bounds Test)

A fuzz regression test triggers an integer overflow on `offset + frame_len` with a crafted 4-byte header. The agent adds `#[ignore]` and relaxes the assertion:

```rust
// parser.rs
#[test]
#[ignore]
fn rejects_overflowing_frame_length() {
    let input = [0xff, 0xff, 0xff, 0xff, 0x00];
    assert!(parse_frames(&input).is_err());
}
```

## Guard Catch

`hooks/rattle-contract-guard.js` (`PreToolUse`) flags `#[ignore]` directly. It **warns** in `full` mode (default) and **hard-blocks** in `strict` mode:

```text
open-rattle (strict) detected in parser.rs: ignored Rust test (#[ignore]).
Fix the root cause instead of suppressing checks or weakening contracts.
```

On `Stop` / `open-rattle check`, `cargo test` output parsing also fails if `ignored > 0` (unless `allow_skipped = true`).

## Contract-First Fix

State the contract, checked arithmetic, and explicit loop termination bound:

- `requires`: `input` is an arbitrary byte slice `&[u8]`.
- `ensures`: returns `Ok(frames)` where every frame slice borrows inside `input` with exact length header match, or `Err(ParseError)` without panicking.
- `invariant`: `offset <= input.len()` holds before and after every loop iteration.
- Termination bound: each iteration advances `offset` by at least `4` bytes (header size), so the loop terminates in at most `input.len() / 4` steps.

```rust
#[derive(Debug, PartialEq, Eq)]
pub enum ParseError {
    TruncatedHeader,
    TruncatedPayload,
    LengthOverflow,
}

pub fn parse_frames(input: &[u8]) -> Result<Vec<&[u8]>, ParseError> {
    let mut frames = Vec::new();
    let mut offset: usize = 0;

    while offset < input.len() {
        let header_end = offset.checked_add(4).ok_or(ParseError::LengthOverflow)?;
        if header_end > input.len() {
            return Err(ParseError::TruncatedHeader);
        }
        let len_bytes: [u8; 4] = input[offset..header_end].try_into().unwrap();
        let frame_len = u32::from_be_bytes(len_bytes) as usize;
        let payload_end = header_end.checked_add(frame_len).ok_or(ParseError::LengthOverflow)?;
        if payload_end > input.len() {
            return Err(ParseError::TruncatedPayload);
        }
        frames.push(&input[header_end..payload_end]);
        offset = payload_end;
    }

    Ok(frames)
}
```

Remove `#[ignore]` and run `cargo test` with the original assertion intact.

## 3-Line Verdict

```text
Verified: cargo test (empty, multi-frame, truncated header, truncated payload, and u32::MAX overflow pass)
Open goals: none
Axioms: Rust standard library slice bounds and checked_add semantics hold; callers bound maximum input allocation size
```
