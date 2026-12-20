"""Hermes Agent plugin adapter for open-rattle (pure Python stdlib)."""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple


def _skills_dir() -> Path:
    """Resolve skills/ across both repo-root and flattened/subdir plugin layouts."""
    here = Path(__file__).resolve().parent
    direct = here / "skills"
    if direct.is_dir():
        return direct
    parent = here.parent / "skills"
    if parent.is_dir():
        return parent
    return direct


REPO_ROOT = Path(__file__).resolve().parent
SKILLS_DIR = _skills_dir()

VALID_MODES: Tuple[str, ...] = ("off", "lite", "full", "strict")
DEFAULT_MODE = "full"
DEFAULT_MODE_ENV = "OPEN_RATTLE_DEFAULT_MODE"

MODE_MARKER_RE = re.compile(r"OPEN-RATTLE MODE (?:ACTIVE — level: ([a-z]+)|OFF)")

SKILL_COMMANDS: Dict[str, str] = {
    "open-rattle-spec": "Draft requires/ensures/invariants/axioms/open goals before editing.",
    "open-rattle-verify": "Inventory and close open goals with real checks and emit Verdict.",
    "open-rattle-audit": "Adversarial read-only audit for weakened contracts, cheating tests, and hidden axioms.",
    "open-rattle-axioms": "Extract the trust boundary and explicit verdict.axioms list.",
    "open-rattle-help": "Quick reference for open-rattle modes, commands, contracts, hooks, and env vars.",
}

ALL_SKILLS: Tuple[str, ...] = ("open-rattle",) + tuple(SKILL_COMMANDS.keys())

_SESSION_MODES: Dict[str, str] = {}

_WRITE_TOOLS = frozenset(
    {
        "write",
        "edit",
        "write_file",
        "write_to_file",
        "edit_file",
        "replace_file_content",
        "multi_replace_file_content",
        "patch_file",
        "apply_patch",
        "patch",
        "create_file",
        "create",
        "multiedit",
        "notebookedit",
        "strreplace",
        "search_replace",
        "replace",
    }
)
_DOC_EXT_RE = re.compile(r"\.(?:md|markdown|txt|rst|adoc)$", re.IGNORECASE)
_TEST_FILE_RE = re.compile(
    r"(?:^|[\\/])(?:__tests__|tests?)[\\/]|(?:^|[\\/])(?:test_[^\\/]*\.(?:py|rs)|tests\.rs)$|(?:\.test\.|\.spec\.|_test\.|\.test_)",
    re.IGNORECASE,
)
_CONTRACT_FILE_RE = re.compile(r"(?:^|[\\/])\.rattle[\\/]contract\.json$", re.IGNORECASE)
_PY_EXT_RE = re.compile(r"\.(?:py|pyi)$", re.IGNORECASE)
_RS_EXT_RE = re.compile(r"\.rs$", re.IGNORECASE)

_TEST_SKIP_RULES: Tuple[Tuple[str, re.Pattern[str], str], ...] = (
    (
        "test-skip",
        re.compile(r"(?:^|[^\w$.])(?:it|test|describe|suite|context|specify|scenario|bench|Deno\.test|QUnit)(?:\.(?:concurrent|sequential|each|for|describe|serial|parallel))*\.skip\s*\("),
        "test skip (.skip())",
    ),
    ("test-only", re.compile(r"\b(?:it|test|describe)\.only\s*\("), "isolated test (.only())"),
    ("test-fixme", re.compile(r"\b(?:test|it|describe)\.fixme\s*\("), "disabled test (.fixme())"),
    ("xit", re.compile(r"\bxit\s*\("), "disabled test (xit())"),
    ("xdescribe", re.compile(r"\bxdescribe\s*\("), "disabled suite (xdescribe())"),
    ("xtest", re.compile(r"\bxtest\s*\("), "disabled test (xtest())"),
    ("pytest-skip", re.compile(r"@pytest\.mark\.skip\b"), "skipped pytest (@pytest.mark.skip)"),
    ("pytest-skipif-true", re.compile(r"@pytest\.mark\.skipif\s*\(\s*True\b"), "skipped pytest (@pytest.mark.skipif(True))"),
    ("pytest-xfail", re.compile(r"@pytest\.mark\.xfail\b"), "expected failure (@pytest.mark.xfail)"),
    ("unittest-skip", re.compile(r"@unittest\.skip\b"), "skipped unittest (@unittest.skip)"),
    ("rust-ignore", re.compile(r"#\[ignore\b"), "ignored Rust test (#[ignore])"),
    ("go-skip", re.compile(r"\bt\.Skip\s*\("), "skipped Go test (t.Skip())"),
    ("go-skipnow", re.compile(r"\bt\.SkipNow\s*\("), "skipped Go test (t.SkipNow())"),
    ("go-skipf", re.compile(r"\bt\.Skipf\s*\("), "skipped Go test (t.Skipf())"),
)

_MISLEADING_ASSERTION_RULES: Tuple[Tuple[str, re.Pattern[str], str], ...] = (
    (
        "expect-vacuous",
        re.compile(r"\bexpect\s*\(\s*(true|false|1)\s*\)\s*\.\s*(?:toBe|toEqual|toStrictEqual)\s*\(\s*\1\s*\)"),
        "vacuous assertion (expect tautology)",
    ),
    ("assert-ok-true", re.compile(r"\bassert\.ok\s*\(\s*true\s*(?:,|\))"), "vacuous assertion (assert.ok(true))"),
    (
        "assert-equal-vacuous",
        re.compile(r"\bassert\.(?:strictEqual|equal)\s*\(\s*(true|false|1)\s*,\s*\1\s*(?:,|\))"),
        "vacuous assertion (assert tautology)",
    ),
    (
        "py-assert-true",
        re.compile(r"^\s*assert\s+True\b(?:\s*,\s*.*)?(?:\s*#.*)?$"),
        "vacuous assertion (assert True)",
    ),
    ("rust-assert-true", re.compile(r"\bassert!\s*\(\s*true\s*(?:,|\))"), "vacuous assertion (assert!(true))"),
    (
        "rust-assert-eq-vacuous",
        re.compile(r"\bassert_eq!\s*\(\s*(true|false|1)\s*,\s*\1\s*(?:,|\))"),
        "vacuous assertion (assert_eq! tautology)",
    ),
    (
        "vacuous-or-assertion",
        re.compile(r"\b(?:assert\b[^\n#]*\bor\s+True\b|(?:expect|assert(?:\.ok)?|assert!)\s*\([^)\n]*\|\|\s*true\b)"),
        "vacuous OR assertion",
    ),
)

_SWALLOWED_ERROR_TEST_RULES: Tuple[Tuple[str, re.Pattern[str], str], ...] = (
    ("js-empty-catch", re.compile(r"\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}"), "swallowed error in test (empty catch block)"),
    ("py-except-pass", re.compile(r"\bexcept(?:[ \t]+[\w., \t()]+)?:\s*(?:#[^\n]*\n\s*)?pass\b"), "swallowed error in test (except ...: pass)"),
)

_SUPPRESSION_RULES: Tuple[Tuple[str, re.Pattern[str], str, str], ...] = (
    ("ts-ignore", re.compile(r"(?:^|[^\\])(?://|/\*)\s*@ts-ignore\b|^\s*\*\s*@ts-ignore\b"), "@ts-ignore", "all"),
    ("ts-nocheck", re.compile(r"(?:^|[^\\])(?://|/\*)\s*@ts-nocheck\b|^\s*\*\s*@ts-nocheck\b"), "@ts-nocheck", "all"),
    ("bare-type-ignore", re.compile(r"#\s*type:\s*ignore\b(?!\[)"), "bare # type: ignore", "py"),
    ("bare-noqa", re.compile(r"#\s*noqa\b(?!\s*:\s*\S)"), "bare # noqa", "py"),
    ("rust-allow-warnings", re.compile(r"^\s*#!?\[allow\(warnings\)\]"), "#[allow(warnings)]", "rs"),
)

_TEST_CASE_RES: Tuple[re.Pattern[str], ...] = (
    re.compile(r"(?:^|[^\w$.])(?:it|test)\s*\("),
    re.compile(r"^\s*(?:async\s+)?def\s+test_\w+\s*\("),
    re.compile(r"^\s*#\[test\]"),
    re.compile(r"^\s*func\s+Test\w+\s*\("),
)
_SKIPPED_TEST_CASE_RES: Tuple[re.Pattern[str], ...] = (
    re.compile(r"(?:^|[^\w$.])(?:it|test)(?:\.(?:concurrent|sequential|each|for|serial|parallel))*\.(?:skip|only|fixme)\s*\("),
    re.compile(r"\b(?:xit|xtest)\s*\("),
)
_TEST_ASSERTION_RES: Tuple[re.Pattern[str], ...] = (
    re.compile(r"\b(?:expect|assert|assert_\w+|assertEqual\w*|assertTrue|assertFalse|assertRaises)\s*[.(]"),
    re.compile(r"^\s*assert\s+"),
)
_STRICT_ASSERTION_RE = re.compile(
    r"\.(?:toBe|toEqual|toStrictEqual|toThrow|toMatch|toContain|toHaveLength)\s*\(|\bassert\.(?:strictEqual|deepStrictEqual|equal|throws|rejects)\s*\(|\bassert_eq!\s*\(|\bassert\b[^#\n]*(?:==|!=|<=|>=|<|>)"
)
_WEAK_ASSERTION_RE = re.compile(r"\.(?:toBeTruthy|toBeDefined)\s*\(\s*\)|\bassert\.ok\s*\(")

_ESLINT_DISABLE_RE = re.compile(r"(?://|/\*|<!--)\s*eslint-disable(?:-next-line|-line)?(?![\w-])([^\n]*)")


def _config_path() -> Path:
    xdg = os.environ.get("XDG_CONFIG_HOME")
    if xdg:
        return Path(xdg) / "open-rattle" / "config.json"
    if os.name == "nt":
        appdata = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
        return Path(appdata) / "open-rattle" / "config.json"
    return Path.home() / ".config" / "open-rattle" / "config.json"


def normalize_mode(value: Any) -> Optional[str]:
    """Normalize a mode string to one of off|lite|full|strict, or None."""
    if not isinstance(value, str):
        return None
    cleaned = value.strip().lower()
    if cleaned in VALID_MODES:
        return cleaned
    return None


def _read_config() -> Dict[str, Any]:
    path = _config_path()
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def read_default_mode() -> str:
    """Resolve default mode from env -> config file -> fallback ('full')."""
    env_mode = normalize_mode(os.environ.get(DEFAULT_MODE_ENV))
    if env_mode:
        return env_mode
    cfg = _read_config()
    cfg_mode = normalize_mode(cfg.get("defaultMode") or cfg.get("default_mode"))
    if cfg_mode:
        return cfg_mode
    return DEFAULT_MODE


def write_default_mode(mode: str) -> str:
    """Persist canonical defaultMode atomically to config.json, refusing to overwrite corrupt JSON."""
    normalized = normalize_mode(mode)
    if not normalized:
        raise ValueError(f"Invalid open-rattle mode: {mode!r} (expected one of {VALID_MODES})")
    path = _config_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    cfg: Dict[str, Any] = {}
    if path.exists():
        raw = path.read_text(encoding="utf-8").lstrip("\ufeff")
        parsed = json.loads(raw)
        if not isinstance(parsed, dict):
            raise ValueError(f"open-rattle config must be a JSON object: {path}")
        cfg = parsed
    cfg["defaultMode"] = normalized
    cfg.pop("default_mode", None)
    tmp_path = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    tmp_path.write_text(json.dumps(cfg, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp_path, path)
    return normalized


def _frontmatter_value(content: str, key: str) -> str:
    """Extract a single-line YAML frontmatter value using pure stdlib."""
    text = content.replace("\r\n", "\n").replace("\r", "\n")
    if not text.startswith("---\n"):
        return ""
    end_idx = text.find("\n---", 3)
    if end_idx == -1:
        return ""
    fm = text[4:end_idx]
    prefix = f"{key}:"
    for line in fm.split("\n"):
        stripped = line.strip()
        if stripped.startswith(prefix):
            val = stripped[len(prefix) :].strip()
            if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
                val = val[1:-1]
            return val
    return ""


def _strip_frontmatter(raw: str) -> str:
    text = raw.replace("\r\n", "\n").replace("\r", "\n")
    if text.startswith("---\n"):
        end_idx = text.find("\n---", 3)
        if end_idx != -1:
            after = text.find("\n", end_idx + 4)
            return "" if after == -1 else text[after + 1 :].strip()
    return text.strip()


def _read_skill_body(skill_name: str) -> str:
    skill_path = _skills_dir() / skill_name / "SKILL.md"
    if not skill_path.is_file():
        return ""
    return _strip_frontmatter(skill_path.read_text(encoding="utf-8"))


def _has_bare_eslint_disable(line: str) -> bool:
    for match in _ESLINT_DISABLE_RE.finditer(line):
        after = re.sub(r"-->.*$", "", re.sub(r"\*/.*$", "", match.group(1) or "")).strip()
        if not after or after.startswith("--"):
            return True
        if not re.match(r"^[\w@/-]+", after):
            return True
    return False


def _split_lines(text: str) -> List[str]:
    if not isinstance(text, str) or not text:
        return []
    return text.replace("\r\n", "\n").replace("\r", "\n").split("\n")


def _subtract_lines_multiset(new_lines: List[str], old_lines: List[str]) -> List[str]:
    counts: Dict[str, int] = {}
    for line in old_lines:
        key = line.strip()
        if key:
            counts[key] = counts.get(key, 0) + 1
    added: List[str] = []
    for line in new_lines:
        key = line.strip()
        if not key:
            continue
        remaining = counts.get(key, 0)
        if remaining > 0:
            counts[key] = remaining - 1
        else:
            added.append(line)
    return added


def _get_file_path(inp: Dict[str, Any]) -> str:
    for key in ("file_path", "filePath", "path", "Path", "TargetFile", "target_file", "notebook_path"):
        val = inp.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return ""


def _read_existing_file_safe(file_path: str, cwd: Optional[str] = None) -> Optional[str]:
    if not file_path:
        return None
    try:
        p = Path(file_path)
        if not p.is_absolute() and cwd:
            p = Path(cwd) / p
        if not p.is_file():
            return None
        return p.read_text(encoding="utf-8")
    except OSError:
        return None


def _looks_like_patch_text(val: Any) -> bool:
    if not isinstance(val, str):
        return False
    return (
        "*** Begin Patch" in val
        or bool(re.search(r"^diff --git ", val, re.MULTILINE))
        or (bool(re.search(r"^\+\+\+ ", val, re.MULTILINE)) and bool(re.search(r"^--- ", val, re.MULTILINE)))
        or bool(re.search(r"^@@ ", val, re.MULTILINE))
    )


def _extract_patch_text(inp: Dict[str, Any], tool_name: str = "") -> Optional[str]:
    for key in ("patch", "patchText", "diff"):
        val = inp.get(key)
        if isinstance(val, str):
            return val
    norm_tool = str(tool_name or "").strip().lower()
    is_patch_tool = norm_tool in ("apply_patch", "patch", "patch_file")
    for key in ("command", "input"):
        val = inp.get(key)
        if isinstance(val, str) and (is_patch_tool or _looks_like_patch_text(val)):
            return val
    return None


def _extract_edit_pair(entry: Any) -> Optional[Tuple[str, str]]:
    if not isinstance(entry, dict):
        return None
    if isinstance(entry.get("new_string"), str):
        old_s = entry["old_string"] if isinstance(entry.get("old_string"), str) else ""
        return (old_s, entry["new_string"])
    if isinstance(entry.get("newString"), str):
        old_s = entry["oldString"] if isinstance(entry.get("oldString"), str) else ""
        return (old_s, entry["newString"])
    if isinstance(entry.get("new_str"), str):
        old_s = entry["old_str"] if isinstance(entry.get("old_str"), str) else ""
        return (old_s, entry["new_str"])
    if isinstance(entry.get("Replacement"), str):
        old_s = entry["Target"] if isinstance(entry.get("Target"), str) else ""
        return (old_s, entry["Replacement"])
    if isinstance(entry.get("ReplacementContent"), str):
        old_s = entry["TargetContent"] if isinstance(entry.get("TargetContent"), str) else ""
        return (old_s, entry["ReplacementContent"])
    return None


def _strip_code_strings_keep_comments(line: str, is_py: bool) -> str:
    s = line or ""
    out: List[str] = []
    i = 0
    n = len(s)
    while i < n:
        ch = s[i]
        if is_py and ch == "#":
            out.append(s[i:])
            return "".join(out)
        if not is_py and ch == "/" and i + 1 < n and s[i + 1] == "/":
            out.append(s[i:])
            return "".join(out)
        if not is_py and ch == "/" and i + 1 < n and s[i + 1] == "*":
            end = s.find("*/", i + 2)
            if end == -1:
                out.append(s[i:])
                return "".join(out)
            out.append(s[i : end + 2])
            i = end + 2
            continue
        if ch in ('"', "'") or (not is_py and ch == "`"):
            quote = ch
            j = i + 1
            closed = False
            while j < n:
                if s[j] == "\\" and j + 1 < n:
                    j += 2
                    continue
                if s[j] == quote:
                    closed = True
                    break
                j += 1
            if closed:
                out.append(quote + quote)
                i = j + 1
                continue
        out.append(ch)
        i += 1
    return "".join(out)


def _diff_lines_multiset(new_lines: List[str], old_lines: List[str]) -> Tuple[List[str], List[str]]:
    return _subtract_lines_multiset(new_lines, old_lines), _subtract_lines_multiset(old_lines, new_lines)


def _count_matching_lines(lines: List[str], patterns: Tuple[re.Pattern[str], ...]) -> int:
    return sum(1 for line in lines if any(p.search(line) for p in patterns))


def _scan_removed_test_lines(file_path: str, added_lines: List[str], removed_lines: List[str]) -> List[Dict[str, str]]:
    if not file_path or not _TEST_FILE_RE.search(file_path) or _DOC_EXT_RE.search(file_path) or not removed_lines:
        return []
    findings: List[Dict[str, str]] = []
    removed_tests = _count_matching_lines(removed_lines, _TEST_CASE_RES)
    added_tests = _count_matching_lines(added_lines, _TEST_CASE_RES + _SKIPPED_TEST_CASE_RES)
    removed_asserts = _count_matching_lines(removed_lines, _TEST_ASSERTION_RES)
    added_asserts = _count_matching_lines(added_lines, _TEST_ASSERTION_RES)
    removed_strict = _count_matching_lines(removed_lines, (_STRICT_ASSERTION_RE,))
    added_strict = _count_matching_lines(added_lines, (_STRICT_ASSERTION_RE,))
    removed_weak = _count_matching_lines(removed_lines, (_WEAK_ASSERTION_RE,))
    added_weak = _count_matching_lines(added_lines, (_WEAK_ASSERTION_RE,))

    if removed_tests > added_tests:
        findings.append(
            {
                "category": "test_deletion",
                "id": "deleted-test-case",
                "label": f"deleted test case(s) without replacement ({removed_tests} removed, {added_tests} added)",
            }
        )
    elif removed_asserts > 0 and added_asserts == 0:
        findings.append(
            {
                "category": "test_deletion",
                "id": "deleted-test-assertion",
                "label": f"removed test assertion(s) without replacement ({removed_asserts} removed)",
            }
        )

    if removed_strict > added_strict and added_weak > removed_weak:
        findings.append(
            {
                "category": "misleading_assertion",
                "id": "weakened-assertion",
                "label": "weakened strict assertion to truthy/defined check",
            }
        )
    return findings


def _extract_patch_diff_lines(patch_text: str) -> Tuple[List[str], List[str]]:
    added: List[str] = []
    removed: List[str] = []
    for line in _split_lines(patch_text):
        if line.startswith("+++") or line.startswith("---"):
            continue
        if line.startswith("+"):
            added.append(line[1:])
        elif line.startswith("-"):
            removed.append(line[1:])
    return _diff_lines_multiset(added, removed)


def _extract_diff_lines(tool_name: str, inp: Dict[str, Any], cwd: Optional[str] = None) -> Tuple[List[str], List[str], str]:
    edits = inp.get("edits") or inp.get("Edits") or inp.get("ReplacementChunks")
    if isinstance(edits, list) and edits:
        added_out: List[str] = []
        removed_out: List[str] = []
        raw_chunks: List[str] = []
        for entry in edits:
            pair = _extract_edit_pair(entry)
            if pair:
                a, r = _diff_lines_multiset(_split_lines(pair[1]), _split_lines(pair[0]))
                added_out.extend(a)
                removed_out.extend(r)
                raw_chunks.append(pair[1])
        return added_out, removed_out, "\n".join(raw_chunks).replace("\r\n", "\n").replace("\r", "\n")

    pair = _extract_edit_pair(inp)
    if pair:
        a, r = _diff_lines_multiset(_split_lines(pair[1]), _split_lines(pair[0]))
        return a, r, pair[1].replace("\r\n", "\n").replace("\r", "\n")

    patch_text = _extract_patch_text(inp, tool_name)
    if patch_text is not None:
        a, r = _extract_patch_diff_lines(patch_text)
        return a, r, patch_text.replace("\r\n", "\n").replace("\r", "\n")

    full_content: Optional[str] = None
    for key in ("content", "Content", "CodeContent", "new_content", "new_source", "file_text", "text"):
        if isinstance(inp.get(key), str):
            full_content = inp[key]
            break

    if full_content is not None:
        new_lines = _split_lines(full_content)
        normalized_raw = full_content.replace("\r\n", "\n").replace("\r", "\n")
        if tool_name.lower() == "notebookedit":
            return [line for line in new_lines if line.strip()], [], normalized_raw
        existing = _read_existing_file_safe(_get_file_path(inp), cwd=cwd)
        if existing is not None:
            a, r = _diff_lines_multiset(new_lines, _split_lines(existing))
            return a, r, normalized_raw
        return [line for line in new_lines if line.strip()], [], normalized_raw

    return [], [], ""


def _reconstruct_contract_text(inp: Dict[str, Any], existing_text: Optional[str]) -> Optional[str]:
    for key in ("content", "Content", "CodeContent", "new_content", "new_source", "file_text", "text"):
        if isinstance(inp.get(key), str):
            return inp[key]

    if not isinstance(existing_text, str):
        return None

    text = existing_text
    edits = inp.get("edits") or inp.get("Edits") or inp.get("ReplacementChunks")
    if isinstance(edits, list) and edits:
        for entry in edits:
            pair = _extract_edit_pair(entry)
            if not pair:
                continue
            if not pair[0] or pair[0] not in text:
                return None
            text = text.replace(pair[0], pair[1], 1)
        return text

    pair = _extract_edit_pair(inp)
    if pair and pair[0] and pair[0] in text:
        return text.replace(pair[0], pair[1], 1)

    return None


def _has_valid_ensure_command(ensures: Any) -> bool:
    if not isinstance(ensures, list):
        return False
    for item in ensures:
        if isinstance(item, str) and item.strip():
            return True
        if isinstance(item, dict):
            cmd = item.get("cmd") if isinstance(item.get("cmd"), str) else item.get("command")
            if isinstance(cmd, str) and cmd.strip():
                return True
    return False


def _check_contract_integrity(file_path: str, inp: Dict[str, Any], cwd: Optional[str] = None) -> List[Dict[str, str]]:
    findings: List[Dict[str, str]] = []
    existing_text = _read_existing_file_safe(file_path, cwd=cwd)
    next_text = _reconstruct_contract_text(inp, existing_text)
    if not next_text:
        return findings

    try:
        next_obj = json.loads(next_text.lstrip("\ufeff"))
    except json.JSONDecodeError:
        return findings
    if not isinstance(next_obj, dict):
        return findings

    prev_obj: Optional[Dict[str, Any]] = None
    if existing_text:
        try:
            parsed = json.loads(existing_text.lstrip("\ufeff"))
            if isinstance(parsed, dict):
                prev_obj = parsed
        except json.JSONDecodeError:
            prev_obj = None

    status = next_obj.get("status").strip().lower() if isinstance(next_obj.get("status"), str) else ""
    if status in ("done", "closed"):
        checks = next_obj.get("checks")
        if isinstance(checks, dict):
            unmet = [k for k, v in checks.items() if v is not True]
            if unmet:
                findings.append(
                    {
                        "category": "contract",
                        "id": "contract-done-with-false-checks",
                        "label": f'contract status "{status}" with unmet checks: {", ".join(unmet)}',
                    }
                )
        open_goals = next_obj.get("open_goals")
        if isinstance(open_goals, list) and len(open_goals) > 0:
            findings.append(
                {
                    "category": "contract",
                    "id": "contract-done-with-open-goals",
                    "label": f'contract status "{status}" with non-empty open_goals ({len(open_goals)})',
                }
            )

    if (
        prev_obj is not None
        and _has_valid_ensure_command(prev_obj.get("ensures"))
        and not _has_valid_ensure_command(next_obj.get("ensures"))
        and status not in ("blocked", "deferred")
    ):
        findings.append(
            {
                "category": "contract",
                "id": "contract-ensures-emptied",
                "label": f'contract removed non-empty ensures while status is "{status or "unspecified"}"',
            }
        )

    return findings


def _parse_apply_patch_sections(patch_text: str) -> List[Tuple[str, str]]:
    sections: List[Tuple[str, List[str]]] = []
    current_path: Optional[str] = None
    current_lines: List[str] = []
    for line in _split_lines(patch_text):
        m = re.match(r"^\*\*\* (?:Add|Update|Delete) File:\s*(.+)$", line)
        if m:
            if current_path is not None:
                sections.append((current_path, current_lines))
            current_path = m.group(1).strip()
            current_lines = []
            continue
        if line.startswith("*** End Patch") or line.startswith("*** Begin Patch"):
            continue
        if current_path is not None:
            current_lines.append(line)
    if current_path is not None:
        sections.append((current_path, current_lines))
    return [(p, "\n".join(lines)) for p, lines in sections]


def evaluate_pre_tool(
    tool_name: str,
    tool_input: Any,
    mode: str = "full",
) -> Dict[str, Any]:
    """Pure stdlib PreToolUse anti-cheat & contract guard matching JS mode matrix."""
    if os.environ.get("OPEN_RATTLE_BYPASS") == "1" or os.environ.get("OPEN_RATTLE_GUARD") == "0":
        return {"action": "allow", "findings": [], "reason": ""}

    effective = normalize_mode(mode) or "off"
    if effective == "off":
        return {"action": "allow", "findings": [], "reason": ""}

    normalized_tool = str(tool_name or "").strip().lower()
    if normalized_tool not in _WRITE_TOOLS:
        return {"action": "allow", "findings": [], "reason": ""}

    inp: Dict[str, Any]
    if isinstance(tool_input, str):
        try:
            parsed = json.loads(tool_input)
            inp = parsed if isinstance(parsed, dict) else {}
        except json.JSONDecodeError:
            if "*** Begin Patch" in tool_input or re.search(r"^[+-]{3} ", tool_input, re.MULTILINE):
                inp = {"patch": tool_input}
            else:
                inp = {}
    elif isinstance(tool_input, dict):
        inp = tool_input
    else:
        inp = {}

    file_path = _get_file_path(inp)
    raw_patch = _extract_patch_text(inp, normalized_tool) or ""

    if not file_path and "*** Begin Patch" in raw_patch:
        sections = _parse_apply_patch_sections(raw_patch)
        if sections:
            aggregated: List[Dict[str, str]] = []
            any_contract = False
            for sec_path, sec_patch in sections:
                sub = evaluate_pre_tool("apply_patch", {"file_path": sec_path, "patch": sec_patch}, mode=effective)
                if sub["findings"]:
                    aggregated.extend(sub["findings"])
                    if any(f.get("category") == "contract" for f in sub["findings"]):
                        any_contract = True
            if not aggregated:
                return {"action": "allow", "findings": [], "reason": ""}
            summary = "; ".join(f["label"] for f in aggregated)
            reason = (
                f"open-rattle ({effective}) detected in patch: {summary}. "
                "Fix the root cause instead of suppressing checks or weakening contracts (bypass: OPEN_RATTLE_BYPASS=1)."
            )
            if effective == "lite":
                return {"action": "warn", "findings": aggregated, "reason": reason} if any_contract else {"action": "allow", "findings": [], "reason": ""}
            return {"action": "warn" if effective == "full" else "deny", "findings": aggregated, "reason": reason}

    if file_path and _DOC_EXT_RE.search(file_path):
        return {"action": "allow", "findings": [], "reason": ""}

    tool_cwd = inp.get("cwd") if isinstance(inp.get("cwd"), str) and inp.get("cwd") else None
    findings: List[Dict[str, str]] = []
    if file_path and _CONTRACT_FILE_RE.search(file_path):
        findings.extend(_check_contract_integrity(file_path, inp, cwd=tool_cwd))
    else:
        added_lines, removed_lines, raw_new_text = _extract_diff_lines(normalized_tool, inp, cwd=tool_cwd)
        check_skips = bool(file_path and _TEST_FILE_RE.search(file_path))
        is_py = bool(file_path and _PY_EXT_RE.search(file_path))
        is_rs = bool(file_path and _RS_EXT_RE.search(file_path))
        seen = set()

        for line in added_lines:
            clean_line = _strip_code_strings_keep_comments(line, is_py)
            if check_skips:
                for rule_id, pattern, label in _TEST_SKIP_RULES:
                    if rule_id not in seen and pattern.search(line):
                        seen.add(rule_id)
                        findings.append({"category": "skip", "id": rule_id, "label": label, "line": line.strip()[:120]})
                for rule_id, pattern, label in _MISLEADING_ASSERTION_RULES:
                    if rule_id not in seen and pattern.search(line):
                        seen.add(rule_id)
                        findings.append({"category": "misleading_assertion", "id": rule_id, "label": label, "line": line.strip()[:120]})
                for rule_id, pattern, label in _SWALLOWED_ERROR_TEST_RULES:
                    if rule_id not in seen and pattern.search(line):
                        seen.add(rule_id)
                        findings.append({"category": "swallowed_error_in_test", "id": rule_id, "label": label, "line": line.strip()[:120]})

            for rule_id, pattern, label, scope in _SUPPRESSION_RULES:
                if file_path and scope == "py" and not is_py:
                    continue
                if file_path and scope == "rs" and not is_rs:
                    continue
                if rule_id not in seen and pattern.search(clean_line):
                    seen.add(rule_id)
                    findings.append({"category": "suppression", "id": rule_id, "label": label, "line": line.strip()[:120]})

            if "bare-eslint-disable" not in seen and _has_bare_eslint_disable(clean_line):
                seen.add("bare-eslint-disable")
                findings.append({"category": "suppression", "id": "bare-eslint-disable", "label": "bare eslint-disable", "line": line.strip()[:120]})

        findings.extend(_scan_removed_test_lines(file_path, added_lines, removed_lines))

        if check_skips and len(added_lines) > 1:
            joined_added = "\n".join(added_lines)
            for rule_id, pattern, label in _SWALLOWED_ERROR_TEST_RULES:
                if rule_id in seen:
                    continue
                match = pattern.search(joined_added)
                if match and (not raw_new_text or pattern.search(raw_new_text)):
                    seen.add(rule_id)
                    findings.append(
                        {
                            "category": "swallowed_error_in_test",
                            "id": rule_id,
                            "label": label,
                            "line": re.sub(r"\s+", " ", match.group(0)).strip()[:120],
                        }
                    )

    if not findings:
        return {"action": "allow", "findings": [], "reason": ""}

    is_contract_issue = any(f.get("category") == "contract" for f in findings)
    summary = "; ".join(f["label"] for f in findings)
    target_label = Path(file_path).name if file_path else tool_name
    reason = (
        f"open-rattle ({effective}) detected in {target_label}: {summary}. "
        "Fix the root cause instead of suppressing checks or weakening contracts (bypass: OPEN_RATTLE_BYPASS=1)."
    )

    if effective == "lite":
        if is_contract_issue:
            return {"action": "warn", "findings": findings, "reason": reason}
        return {"action": "allow", "findings": [], "reason": ""}

    if effective == "full":
        return {"action": "warn", "findings": findings, "reason": reason}

    return {"action": "deny", "findings": findings, "reason": reason}


def filter_skill_body_for_mode(body: str, mode: str) -> str:
    """Filter the modes table and worked examples in SKILL.md body to the active mode."""
    normalized = normalize_mode(mode) or DEFAULT_MODE
    if normalized == "off":
        return ""

    out_lines: List[str] = []
    mode_row_re = re.compile(r"^\|\s*\*\*(lite|full|strict|off)\*\*\s*\|", re.IGNORECASE)
    example_re = re.compile(r"^-\s*(lite|full|strict|off)\s*:", re.IGNORECASE)

    for line in body.replace("\r\n", "\n").split("\n"):
        row_match = mode_row_re.match(line.strip())
        if row_match:
            if row_match.group(1).lower() == normalized:
                out_lines.append(line)
            continue

        ex_match = example_re.match(line.strip())
        if ex_match:
            if ex_match.group(1).lower() == normalized:
                out_lines.append(line)
            continue

        out_lines.append(line)

    return "\n".join(out_lines).strip()


def build_injected_context(mode: str) -> str:
    """Build cache-stable context payload from skills/open-rattle/SKILL.md."""
    normalized = normalize_mode(mode) or read_default_mode()
    if normalized == "off":
        return (
            "OPEN-RATTLE MODE OFF\n\n"
            "open-rattle contract-first instructions are temporarily disabled for this session."
        )

    raw_body = _read_skill_body("open-rattle")
    filtered = filter_skill_body_for_mode(raw_body, normalized)
    header = f"OPEN-RATTLE MODE ACTIVE — level: {normalized}"
    return f"{header}\n\n{filtered}" if filtered else header


def _extract_api_content_text(message: Any) -> str:
    if not isinstance(message, dict):
        return ""
    api_content = message.get("api_content")
    if isinstance(api_content, str):
        return api_content
    if isinstance(api_content, list):
        parts: List[str] = []
        for item in api_content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and isinstance(item.get("text"), str):
                parts.append(item["text"])
        return "\n".join(parts)
    return ""


def _detect_mode_from_history(conversation_history: Any) -> Optional[str]:
    if not isinstance(conversation_history, list):
        return None
    for message in reversed(conversation_history):
        text = _extract_api_content_text(message)
        if not text:
            continue
        matches = list(MODE_MARKER_RE.finditer(text))
        if matches:
            level = matches[-1].group(1)
            return level.lower() if level else "off"
    return None


def _pre_llm_call(
    conversation_history: Optional[List[Dict[str, Any]]] = None,
    session_id: Optional[str] = None,
    platform: Optional[str] = None,
    **kwargs: Any,
) -> Dict[str, Any]:
    """Hermes pre_llm_call hook with cache-stable mode replay from conversation_history."""
    payload = kwargs.get("payload") if isinstance(kwargs.get("payload"), dict) else {}
    history = (
        conversation_history
        if conversation_history is not None
        else payload.get("conversation_history")
    )
    sid = session_id if session_id is not None else payload.get("session_id")
    plat = platform if platform is not None else payload.get("platform")

    explicit_mode = _SESSION_MODES.get(str(sid)) if sid else None
    if plat == "subagent" and explicit_mode is None:
        return {}

    history_mode = _detect_mode_from_history(history)
    active_mode = explicit_mode or history_mode or read_default_mode()

    if active_mode == "off" and history_mode is None and explicit_mode is None:
        return {}

    # Cache-stable replay: skip reinjection when history already carries the active mode.
    if history_mode == active_mode:
        return {}

    return {"context": build_injected_context(active_mode)}


def _pre_tool_call(
    tool_name: Optional[str] = None,
    tool_input: Any = None,
    session_id: Optional[str] = None,
    **kwargs: Any,
) -> Dict[str, Any]:
    """Hermes pre_tool_call hook wired to evaluate_pre_tool."""
    payload = kwargs.get("payload") if isinstance(kwargs.get("payload"), dict) else {}
    if isinstance(tool_name, dict) and tool_input is None:
        payload = tool_name
        tool_name = payload.get("tool_name") or payload.get("name") or payload.get("tool")
        tool_input = payload.get("tool_input") or payload.get("input") or payload.get("args")

    name = tool_name or payload.get("tool_name") or payload.get("name") or kwargs.get("name") or ""
    inp = (
        tool_input
        if tool_input is not None
        else (payload.get("tool_input") or payload.get("input") or kwargs.get("args") or {})
    )
    sid = session_id if session_id is not None else payload.get("session_id")
    mode = (_SESSION_MODES.get(str(sid)) if sid else None) or read_default_mode()

    res = evaluate_pre_tool(str(name), inp, mode=mode)
    if res["action"] == "deny":
        return {
            "action": "block",
            "message": res["reason"],
            "block": True,
            "reason": res["reason"],
            "findings": res["findings"],
        }
    if res["action"] == "warn":
        return {"warning": res["reason"], "reason": res["reason"], "findings": res["findings"]}
    return {}


_DEFAULT_MAX_BLOCKS = 3
_DEFAULT_BUDGET_SECS = 20
_DEFAULT_RULE_TIMEOUT_SECS = 10


def _strip_toml_comment(line: str) -> str:
    in_single = False
    in_double = False
    escaped = False
    for idx, ch in enumerate(line):
        if in_double:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_double = False
            continue
        if in_single:
            if ch == "'":
                in_single = False
            continue
        if ch == '"':
            in_double = True
        elif ch == "'":
            in_single = True
        elif ch == "#":
            return line[:idx]
    return line


def _parse_toml_value(raw: str) -> Any:
    val = raw.strip()
    if not val:
        return ""
    if val.startswith('"') and val.endswith('"') and len(val) >= 2:
        inner = val[1:-1]
        return re.sub(
            r'\\(["\\ntr])',
            lambda m: {"n": "\n", "t": "\t", "r": "\r"}.get(m.group(1), m.group(1)),
            inner,
        )
    if val.startswith("'") and val.endswith("'") and len(val) >= 2:
        return val[1:-1]
    if val == "true":
        return True
    if val == "false":
        return False
    if re.match(r"^-?\d+$", val):
        return int(val)
    if re.match(r"^-?\d+\.\d+$", val):
        return float(val)
    return val


def _parse_simple_rattle_toml(text: str) -> Dict[str, Any]:
    result: Dict[str, Any] = {
        "mode": None,
        "circuit_breaker": {
            "max_consecutive_blocks": _DEFAULT_MAX_BLOCKS,
            "total_ensures_budget_secs": _DEFAULT_BUDGET_SECS,
        },
        "ensures": [],
    }
    clean = text.lstrip("\ufeff")
    section = "root"
    current_ensure: Optional[Dict[str, Any]] = None
    for raw_line in clean.splitlines():
        line = _strip_toml_comment(raw_line).strip()
        if not line:
            continue
        if line == "[[ensures]]":
            section = "ensures"
            current_ensure = {}
            result["ensures"].append(current_ensure)
            continue
        if line == "[circuit_breaker]":
            section = "circuit_breaker"
            current_ensure = None
            continue
        if line.startswith("["):
            section = "other"
            current_ensure = None
            continue
        if "=" not in line:
            continue
        key, raw_val = line.split("=", 1)
        key = key.strip()
        val = _parse_toml_value(raw_val)
        if section == "root" and key == "mode" and isinstance(val, str):
            result["mode"] = normalize_mode(val)
        elif section == "circuit_breaker" and key in ("max_consecutive_blocks", "total_ensures_budget_secs"):
            if isinstance(val, (int, float)) and not isinstance(val, bool) and val > 0:
                result["circuit_breaker"][key] = int(val)
        elif section == "ensures" and current_ensure is not None:
            if key in ("name", "cmd", "cwd", "expect_exit", "expect_stdout_contains", "expect_stdout_eq", "timeout_secs"):
                current_ensure[key] = val
    return result


def _find_active_contract_files(start_cwd: str) -> Dict[str, Optional[Path]]:
    contract_path: Optional[Path] = None
    toml_path: Optional[Path] = None
    root: Optional[Path] = None
    cur = Path(start_cwd).resolve()
    while True:
        cand_contract = cur / ".rattle" / "contract.json"
        if contract_path is None and cand_contract.is_file():
            contract_path = cand_contract
            root = root or cur
        cand_toml = cur / "rattle.toml"
        if toml_path is None and cand_toml.is_file():
            toml_path = cand_toml
            root = root or cur
        if (contract_path is not None and toml_path is not None) or (cur / ".git").exists():
            break
        parent = cur.parent
        if parent == cur:
            break
        cur = parent
    return {"contract": contract_path, "toml": toml_path, "root": root}


def _record_stop_block_state(session_id: str, reason: str, attempt: int) -> None:
    state_dir = os.environ.get("OPEN_RATTLE_STATE_DIR", "").strip()
    if not state_dir:
        return
    try:
        stop_dir = Path(state_dir) / "stop-state"
        stop_dir.mkdir(parents=True, exist_ok=True)
        key = hashlib.sha256(f"hermes:{session_id or 'default'}".encode("utf-8")).hexdigest()[:16]
        state_file = stop_dir / f"hermes-{key}.json"
        prev_blocks = 0
        if state_file.is_file():
            try:
                prev = json.loads(state_file.read_text(encoding="utf-8"))
                if isinstance(prev, dict) and isinstance(prev.get("consecutive_blocks"), int):
                    prev_blocks = prev["consecutive_blocks"]
            except (OSError, json.JSONDecodeError):
                prev_blocks = 0
        consecutive = max(prev_blocks + 1, int(attempt) + 1)
        payload = {
            "consecutive_blocks": consecutive,
            "last_reason": reason[:240],
            "updated_at": int(time.time()),
        }
        tmp = state_file.with_name(f".{state_file.name}.{os.getpid()}.tmp")
        tmp.write_text(json.dumps(payload) + "\n", encoding="utf-8")
        os.replace(tmp, state_file)
    except OSError:
        pass


def _run_ensures_rules(
    rules: List[Dict[str, Any]],
    cwd: Path,
    budget_secs: int = _DEFAULT_BUDGET_SECS,
) -> List[str]:
    start = time.monotonic()
    budget = max(1.0, float(budget_secs or _DEFAULT_BUDGET_SECS))
    failures: List[str] = []
    for idx, rule in enumerate(rules):
        cmd = rule.get("cmd")
        if not isinstance(cmd, str) or not cmd.strip():
            continue
        name = str(rule.get("name") or f"ensures-{idx + 1}").strip()
        remaining = budget - (time.monotonic() - start)
        if remaining <= 0:
            failures.append(f"- {name} (`{cmd}`): total ensures budget ({int(budget)}s) exceeded")
            continue
        raw_to = rule.get("timeout_secs", _DEFAULT_RULE_TIMEOUT_SECS)
        rule_timeout = float(raw_to) if isinstance(raw_to, (int, float)) and raw_to > 0 else _DEFAULT_RULE_TIMEOUT_SECS
        timeout = min(remaining, max(0.1, rule_timeout))
        rule_cwd = (cwd / str(rule["cwd"])).resolve() if isinstance(rule.get("cwd"), str) and rule["cwd"].strip() else cwd
        expect_exit = rule["expect_exit"] if isinstance(rule.get("expect_exit"), int) and not isinstance(rule.get("expect_exit"), bool) else 0
        try:
            proc = subprocess.run(
                cmd,
                shell=True,
                cwd=str(rule_cwd),
                capture_output=True,
                text=True,
                timeout=timeout,
            )
            rule_errors: List[str] = []
            if proc.returncode != expect_exit:
                rule_errors.append(f"exit {proc.returncode} (expected {expect_exit})")
            stdout = proc.stdout or ""
            if isinstance(rule.get("expect_stdout_contains"), str) and rule["expect_stdout_contains"] not in stdout:
                rule_errors.append(f'stdout missing "{rule["expect_stdout_contains"]}"')
            if isinstance(rule.get("expect_stdout_eq"), str):
                if stdout.rstrip("\r\n") != rule["expect_stdout_eq"].rstrip("\r\n"):
                    rule_errors.append("stdout mismatch")
            if rule_errors:
                failures.append(f"- {name} (`{cmd}`): {'; '.join(rule_errors)}")
        except subprocess.TimeoutExpired:
            failures.append(f"- {name} (`{cmd}`): timed out after {int(round(timeout))}s")
        except OSError as exc:
            failures.append(f"- {name} (`{cmd}`): spawn error: {exc}")
    return failures


def _pre_verify(
    session_id: str = "",
    coding: bool = False,
    attempt: int = 0,
    cwd: Optional[str] = None,
    **_: Any,
) -> Dict[str, Any]:
    """Hermes pre_verify verification/stop gate backed by .rattle/contract.json & rattle.toml."""
    if os.environ.get("OPEN_RATTLE_BYPASS") == "1" or os.environ.get("OPEN_RATTLE_ENSURES") == "0":
        return {}

    sid = str(session_id or "")
    active_cwd = cwd or os.getcwd()
    files = _find_active_contract_files(active_cwd)
    contract_path = files["contract"]
    toml_path = files["toml"]
    root_dir = files["root"] or Path(active_cwd).resolve()

    if contract_path is None and toml_path is None:
        return {}

    toml_cfg: Optional[Dict[str, Any]] = None
    if toml_path is not None:
        try:
            toml_cfg = _parse_simple_rattle_toml(toml_path.read_text(encoding="utf-8"))
        except OSError:
            toml_cfg = None

    effective_mode = (_SESSION_MODES.get(sid) if sid else None) or (toml_cfg.get("mode") if toml_cfg else None) or read_default_mode()
    if effective_mode == "off":
        return {}

    cb = (toml_cfg or {}).get("circuit_breaker") or {}
    max_blocks = int(cb.get("max_consecutive_blocks") or _DEFAULT_MAX_BLOCKS)
    budget_secs = int(cb.get("total_ensures_budget_secs") or _DEFAULT_BUDGET_SECS)
    try:
        attempt_num = int(attempt or 0)
    except (TypeError, ValueError):
        attempt_num = 0
    if attempt_num >= max_blocks:
        return {}

    contract: Optional[Dict[str, Any]] = None
    if contract_path is not None:
        try:
            parsed = json.loads(contract_path.read_text(encoding="utf-8").lstrip("\ufeff"))
            if isinstance(parsed, dict):
                contract = parsed
        except (OSError, json.JSONDecodeError):
            contract = None

    def _block(msg: str) -> Dict[str, Any]:
        _record_stop_block_state(sid, msg, attempt_num)
        return {"action": "continue", "message": msg, "decision": "block", "reason": msg}

    if contract is not None:
        status = contract.get("status").strip().lower() if isinstance(contract.get("status"), str) else ""
        if status in ("blocked", "deferred"):
            return {}
        if status == "open":
            checks = contract.get("checks") if isinstance(contract.get("checks"), dict) else {}
            unmet = [k for k, v in checks.items() if v is not True]
            detail = f" (unmet checks: {', '.join(unmet)})" if unmet else ""
            return _block(
                f'open-rattle: .rattle/contract.json is still "open"{detail}. '
                'Close open goals and set status to "done" (or "blocked" if genuinely stuck).'
            )
        if status in ("done", "closed"):
            problems: List[str] = []
            open_goals = contract.get("open_goals")
            if isinstance(open_goals, list) and open_goals:
                problems.append(f"non-empty open_goals ({len(open_goals)})")
            checks = contract.get("checks")
            if isinstance(checks, dict):
                unmet = [k for k, v in checks.items() if v is not True]
                if unmet:
                    problems.append(f"unmet checks: {', '.join(unmet)}")
            if problems:
                return _block(f'open-rattle: contract.json is "{status}" with {"; ".join(problems)}.')

    # Combine ensures rules from rattle.toml and contract.json
    rules: List[Dict[str, Any]] = []
    if toml_cfg and isinstance(toml_cfg.get("ensures"), list) and (contract is not None or (coding and effective_mode in ("full", "strict"))):
        for r in toml_cfg["ensures"]:
            if isinstance(r, dict):
                rules.append(r)
    if contract and isinstance(contract.get("ensures"), list):
        for r in contract["ensures"]:
            if isinstance(r, dict):
                rules.append(r)

    if not rules:
        return {}

    failures = _run_ensures_rules(rules, root_dir, budget_secs=budget_secs)
    if failures:
        return _block(
            f"open-rattle ensures check failed ({len(failures)}/{len(rules)}):\n" + "\n".join(failures)
        )
    return {}


def _check_slash_access(event: Any = None, ctx: Any = None) -> bool:
    """Guard gateway slash-command rewrites against unauthorized callers."""
    if isinstance(event, dict):
        for flag in ("authorized", "allowed", "is_authorized"):
            if event.get(flag) is False:
                return False
        user = event.get("user")
        if isinstance(user, dict) and user.get("authorized") is False:
            return False

    if ctx is not None:
        checker = getattr(ctx, "check_slash_access", None)
        if callable(checker):
            return bool(checker(event))

    return True


def rewrite_gateway_command(
    raw_text: str,
    event: Any = None,
    ctx: Any = None,
) -> Optional[str]:
    """Rewrite authorized /open-rattle-* gateway commands into skill prompts."""
    if not isinstance(raw_text, str):
        return None
    stripped = raw_text.strip()
    if not stripped.startswith("/"):
        return None

    parts = stripped[1:].split(None, 1)
    if not parts:
        return None

    cmd = parts[0].lower()
    args = parts[1].strip() if len(parts) > 1 else ""
    if cmd not in SKILL_COMMANDS:
        return None

    if not _check_slash_access(event, ctx):
        return None

    body = _read_skill_body(cmd)
    if not body:
        return None
    if args:
        return f"{body}\n\nTarget: {args}"
    return body


def _make_pre_gateway_dispatch(ctx: Any) -> Callable[..., Any]:
    def _pre_gateway_dispatch(event: Any = None, **kwargs: Any) -> Any:
        text = None
        if isinstance(event, dict):
            text = event.get("text") or event.get("message") or event.get("content")
        elif isinstance(kwargs.get("text"), str):
            text = kwargs["text"]

        if not isinstance(text, str):
            return None

        rewritten = rewrite_gateway_command(text, event=event, ctx=ctx)
        if rewritten is None:
            return None

        if isinstance(event, dict):
            return {**event, "action": "rewrite", "text": rewritten, "rewritten": True}
        return {"action": "rewrite", "text": rewritten, "rewritten": True}

    return _pre_gateway_dispatch


def _handle_mode_command(args: str = "", session_id: Optional[str] = None, **_: Any) -> str:
    tokens = args.strip().split() if isinstance(args, str) else []
    sid = str(session_id) if session_id else "__default__"
    current = _SESSION_MODES.get(sid) or read_default_mode()

    if not tokens:
        if current == "off":
            restored = read_default_mode()
            if restored == "off":
                restored = DEFAULT_MODE
            _SESSION_MODES[sid] = restored
            return f"open-rattle mode activated: {restored}"
        return f"open-rattle mode is currently: {current} (default: {read_default_mode()})"

    head = tokens[0].lower()
    if head == "status":
        return f"open-rattle mode is currently: {current} (default: {read_default_mode()})"

    if head == "default":
        if len(tokens) < 2:
            return "Usage: /open-rattle default <lite|full|strict|off>"
        target = normalize_mode(tokens[1])
        if not target:
            return "Usage: /open-rattle default <lite|full|strict|off>"
        write_default_mode(target)
        return f"open-rattle default mode set to: {target}"

    target = normalize_mode(head)
    if target:
        _SESSION_MODES[sid] = target
        return f"open-rattle mode switched to: {target}"

    return "Usage: /open-rattle [lite|full|strict|off|status|default <mode>]"


def _make_skill_command_handler(skill_name: str) -> Callable[..., str]:
    def _handler(args: str = "", **_: Any) -> str:
        body = _read_skill_body(skill_name)
        if not body:
            return f"Skill not found: skills/{skill_name}/SKILL.md"
        trimmed = args.strip() if isinstance(args, str) else ""
        return f"{body}\n\nTarget: {trimmed}" if trimmed else body

    return _handler


def register(ctx: Any) -> None:
    """Register open-rattle skills, hooks, and slash commands with Hermes Agent."""
    skills_dir = _skills_dir()
    register_skill = getattr(ctx, "register_skill", None)
    if callable(register_skill):
        for skill_name in ALL_SKILLS:
            skill_path = Path(skills_dir) / skill_name / "SKILL.md"
            description = ""
            if skill_path.is_file():
                try:
                    description = _frontmatter_value(skill_path.read_text(encoding="utf-8"), "description")
                except OSError:
                    description = ""
            if not description:
                description = SKILL_COMMANDS.get(
                    skill_name,
                    "Contract-first engineering mode inspired by Anthropic's Rattle.",
                )
            register_skill(
                name=skill_name,
                path=Path(skill_path),
                description=description,
            )

    register_hook = getattr(ctx, "register_hook", None) or getattr(ctx, "hook", None)
    if callable(register_hook):
        register_hook("pre_llm_call", _pre_llm_call)
        register_hook("pre_tool_call", _pre_tool_call)
        register_hook("pre_gateway_dispatch", _make_pre_gateway_dispatch(ctx))
        register_hook("pre_verify", _pre_verify)

    register_command = getattr(ctx, "register_command", None)
    if callable(register_command):
        register_command(
            name="open-rattle",
            handler=_handle_mode_command,
            description="Switch or inspect open-rattle mode (lite|full|strict|off|status|default <mode>).",
        )
        for skill_name, desc in SKILL_COMMANDS.items():
            register_command(
                name=skill_name,
                handler=_make_skill_command_handler(skill_name),
                description=desc,
            )


__all__ = [
    "ALL_SKILLS",
    "DEFAULT_MODE",
    "DEFAULT_MODE_ENV",
    "MODE_MARKER_RE",
    "SKILL_COMMANDS",
    "VALID_MODES",
    "_check_slash_access",
    "_pre_llm_call",
    "_pre_verify",
    "_skills_dir",
    "build_injected_context",
    "evaluate_pre_tool",
    "filter_skill_body_for_mode",
    "normalize_mode",
    "read_default_mode",
    "register",
    "rewrite_gateway_command",
    "write_default_mode",
]
