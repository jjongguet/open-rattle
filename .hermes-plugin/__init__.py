"""Thin Hermes Agent plugin shim that re-exports the root open-rattle adapter."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

_ROOT_INIT = Path(__file__).resolve().parent.parent / "__init__.py"
_MODULE_NAME = "open_rattle_root"

_existing = sys.modules.get(_MODULE_NAME)
if _existing is not None and getattr(_existing, "__file__", None) == str(_ROOT_INIT):
    _root = _existing
else:
    _spec = importlib.util.spec_from_file_location(_MODULE_NAME, _ROOT_INIT)
    if _spec is None or _spec.loader is None:
        raise ImportError(f"Could not load open-rattle root module from {_ROOT_INIT}")
    _root = importlib.util.module_from_spec(_spec)
    sys.modules[_MODULE_NAME] = _root
    _spec.loader.exec_module(_root)

register = _root.register
SKILL_COMMANDS = _root.SKILL_COMMANDS
filter_skill_body_for_mode = _root.filter_skill_body_for_mode
build_injected_context = _root.build_injected_context
_pre_llm_call = _root._pre_llm_call
_skills_dir = _root._skills_dir
evaluate_pre_tool = _root.evaluate_pre_tool
rewrite_gateway_command = _root.rewrite_gateway_command

__all__ = [
    "register",
    "SKILL_COMMANDS",
    "filter_skill_body_for_mode",
    "build_injected_context",
    "_pre_llm_call",
    "_skills_dir",
    "evaluate_pre_tool",
    "rewrite_gateway_command",
]
