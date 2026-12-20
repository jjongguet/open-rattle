"""Hermes Agent plugin adapter for open-rattle (pure Python stdlib)."""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

REPO_ROOT = Path(__file__).resolve().parent
SKILLS_DIR = REPO_ROOT / "skills"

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


def _config_path() -> Path:
    xdg = os.environ.get("XDG_CONFIG_HOME")
    base = Path(xdg) if xdg else (Path.home() / ".config")
    return base / "open-rattle" / "config.json"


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
    cfg_mode = normalize_mode(cfg.get("default_mode") or cfg.get("defaultMode"))
    if cfg_mode:
        return cfg_mode
    return DEFAULT_MODE


def write_default_mode(mode: str) -> str:
    """Persist default mode to ~/.config/open-rattle/config.json."""
    normalized = normalize_mode(mode)
    if not normalized:
        raise ValueError(f"Invalid open-rattle mode: {mode!r} (expected one of {VALID_MODES})")
    path = _config_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    cfg = _read_config()
    cfg["default_mode"] = normalized
    path.write_text(json.dumps(cfg, indent=2) + "\n", encoding="utf-8")
    return normalized


def _strip_frontmatter(raw: str) -> str:
    text = raw.replace("\r\n", "\n").replace("\r", "\n")
    if text.startswith("---\n"):
        end_idx = text.find("\n---", 3)
        if end_idx != -1:
            after = text.find("\n", end_idx + 4)
            return "" if after == -1 else text[after + 1 :].strip()
    return text.strip()


def _read_skill_body(skill_name: str) -> str:
    skill_path = SKILLS_DIR / skill_name / "SKILL.md"
    if not skill_path.is_file():
        return ""
    return _strip_frontmatter(skill_path.read_text(encoding="utf-8"))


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

    explicit_mode = _SESSION_MODES.get(str(sid)) if sid else None
    history_mode = _detect_mode_from_history(history)
    active_mode = explicit_mode or history_mode or read_default_mode()

    if active_mode == "off" and history_mode is None and explicit_mode is None:
        return {}

    # Cache-stable replay: skip reinjection when history already carries the active mode.
    if history_mode == active_mode:
        return {}

    return {"context": build_injected_context(active_mode)}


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
            return {**event, "text": rewritten, "rewritten": True}
        return {"text": rewritten, "rewritten": True}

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
    register_skill = getattr(ctx, "register_skill", None)
    if callable(register_skill):
        for skill_name in ALL_SKILLS:
            skill_path = SKILLS_DIR / skill_name / "SKILL.md"
            register_skill(
                name=skill_name,
                path=str(skill_path),
                description=SKILL_COMMANDS.get(
                    skill_name,
                    "Contract-first engineering mode inspired by Anthropic's Rattle.",
                ),
            )

    register_hook = getattr(ctx, "register_hook", None) or getattr(ctx, "hook", None)
    if callable(register_hook):
        register_hook("pre_llm_call", _pre_llm_call)
        register_hook("pre_gateway_dispatch", _make_pre_gateway_dispatch(ctx))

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
    "build_injected_context",
    "filter_skill_body_for_mode",
    "normalize_mode",
    "read_default_mode",
    "register",
    "rewrite_gateway_command",
    "write_default_mode",
]
