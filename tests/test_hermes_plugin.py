"""Pure stdlib unittest suite for open-rattle Hermes Agent plugin."""

from __future__ import annotations

import importlib.util
import os
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
ROOT_INIT = REPO_ROOT / "__init__.py"
SHIM_INIT = REPO_ROOT / ".hermes-plugin" / "__init__.py"


def _load_module(module_name: str, file_path: Path):
    spec = importlib.util.spec_from_file_location(module_name, file_path)
    if spec is None or spec.loader is None:
        raise ImportError(f"Could not load {module_name} from {file_path}")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[module_name] = mod
    spec.loader.exec_module(mod)
    return mod


root_plugin = _load_module("open_rattle_root_test", ROOT_INIT)
shim_plugin = _load_module("open_rattle_shim_test", SHIM_INIT)
shim_root = sys.modules["open_rattle_root"]


class _FakeCtx:
    def __init__(self, allow_slash: bool = True):
        self.skills = []
        self.hooks = {}
        self.commands = {}
        self.allow_slash = allow_slash

    def register_skill(self, **kwargs):
        self.skills.append(kwargs)

    def register_hook(self, name, fn):
        self.hooks[name] = fn

    def register_command(self, **kwargs):
        self.commands[kwargs["name"]] = kwargs["handler"]

    def check_slash_access(self, _event):
        return self.allow_slash


class HermesPluginTests(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory(prefix="open-rattle-hermes-")
        self._saved_env = {
            "XDG_CONFIG_HOME": os.environ.get("XDG_CONFIG_HOME"),
            "XDG_STATE_HOME": os.environ.get("XDG_STATE_HOME"),
            "OPEN_RATTLE_STATE_DIR": os.environ.get("OPEN_RATTLE_STATE_DIR"),
            "OPEN_RATTLE_DEFAULT_MODE": os.environ.get("OPEN_RATTLE_DEFAULT_MODE"),
        }
        os.environ["XDG_CONFIG_HOME"] = self._tmpdir.name
        os.environ["XDG_STATE_HOME"] = str(Path(self._tmpdir.name) / "xdg-state")
        os.environ.pop("OPEN_RATTLE_STATE_DIR", None)
        os.environ.pop("OPEN_RATTLE_DEFAULT_MODE", None)
        root_plugin._SESSION_MODES.clear()
        shim_root._SESSION_MODES.clear()

    def tearDown(self):
        root_plugin._SESSION_MODES.clear()
        shim_root._SESSION_MODES.clear()
        for key, value in self._saved_env.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
        self._tmpdir.cleanup()

    def test_shim_reexports_root_symbols(self):
        for symbol in (
            "register",
            "ALL_SKILLS",
            "DEFAULT_MODE",
            "SKILL_COMMANDS",
            "filter_skill_body_for_mode",
            "build_injected_context",
            "_pre_llm_call",
            "_pre_tool_call",
            "_pre_verify",
            "evaluate_pre_tool",
            "normalize_mode",
            "read_default_mode",
            "write_default_mode",
            "rewrite_gateway_command",
        ):
            self.assertTrue(hasattr(shim_plugin, symbol), f"missing shim symbol: {symbol}")
        self.assertEqual(len(shim_plugin.SKILL_COMMANDS), 5)

    def test_filter_skill_body_for_mode(self):
        sample = "\n".join(
            [
                "| **lite** | lite row |",
                "| **full** | full row |",
                "| **strict** | strict row |",
                "| **off** | off row |",
                '- lite: "lite ex"',
                '- strict: "strict ex"',
                "- normal bullet stays",
            ]
        )
        filtered = root_plugin.filter_skill_body_for_mode(sample, "strict")
        self.assertIn("| **strict** | strict row |", filtered)
        self.assertNotIn("| **lite** | lite row |", filtered)
        self.assertNotIn("| **full** | full row |", filtered)
        self.assertNotIn("| **off** | off row |", filtered)
        self.assertIn('- strict: "strict ex"', filtered)
        self.assertNotIn('- lite: "lite ex"', filtered)
        self.assertIn("- normal bullet stays", filtered)
        self.assertEqual(root_plugin.filter_skill_body_for_mode(sample, "off"), "")

    def test_build_injected_context_active_and_off(self):
        ctx_strict = root_plugin.build_injected_context("strict")
        self.assertTrue(ctx_strict.startswith("OPEN-RATTLE MODE ACTIVE — level: strict"))
        self.assertIn("| **strict** |", ctx_strict)
        self.assertNotIn("| **lite** |", ctx_strict)

        ctx_off = root_plugin.build_injected_context("off")
        self.assertTrue(ctx_off.startswith("OPEN-RATTLE MODE OFF"))

    def test_pre_llm_call_replay_and_mode_switch_off(self):
        # Missing history uses default ("full")
        fresh = root_plugin._pre_llm_call(conversation_history=[], session_id="s1")
        self.assertIn("OPEN-RATTLE MODE ACTIVE — level: full", fresh["context"])

        # History already matching active mode skips reinjection (cache-stable replay)
        strict_history = [{"api_content": "OPEN-RATTLE MODE ACTIVE — level: strict"}]
        replayed = root_plugin._pre_llm_call(conversation_history=strict_history, session_id="s2")
        self.assertEqual(replayed, {})

        # Explicit mode switch differing from history reinjects the new mode
        root_plugin._SESSION_MODES["s2"] = "lite"
        changed = root_plugin._pre_llm_call(conversation_history=strict_history, session_id="s2")
        self.assertIn("OPEN-RATTLE MODE ACTIVE — level: lite", changed["context"])

        # Switching off emits OPEN-RATTLE MODE OFF marker when history was active
        root_plugin._SESSION_MODES["s2"] = "off"
        turned_off = root_plugin._pre_llm_call(conversation_history=strict_history, session_id="s2")
        self.assertTrue(turned_off["context"].startswith("OPEN-RATTLE MODE OFF"))

        # Already off in history skips reinjection
        off_history = [{"api_content": "OPEN-RATTLE MODE OFF"}]
        still_off = root_plugin._pre_llm_call(conversation_history=off_history, session_id="s2")
        self.assertEqual(still_off, {})

        # Default off with no explicit mode or history returns empty dict
        os.environ["OPEN_RATTLE_DEFAULT_MODE"] = "off"
        silent = root_plugin._pre_llm_call(conversation_history=[], session_id="s-off")
        self.assertEqual(silent, {})

    def test_rewrite_gateway_command_and_access_guard(self):
        rewritten = root_plugin.rewrite_gateway_command("/open-rattle-audit diff")
        self.assertIsNotNone(rewritten)
        self.assertIn("Target: diff", rewritten)

        denied_ctx = _FakeCtx(allow_slash=False)
        self.assertIsNone(
            root_plugin.rewrite_gateway_command("/open-rattle-audit diff", ctx=denied_ctx)
        )
        self.assertIsNone(
            root_plugin.rewrite_gateway_command(
                "/open-rattle-audit diff", event={"authorized": False}
            )
        )
        self.assertIsNone(root_plugin.rewrite_gateway_command("/unrelated-command arg"))
        self.assertIsNone(root_plugin.rewrite_gateway_command("plain message"))

    def test_register_and_mode_command(self):
        ctx = _FakeCtx()
        shim_plugin.register(ctx)
        self.assertEqual(len(ctx.skills), 6)
        for skill in ctx.skills:
            self.assertIsInstance(skill["path"], Path)
            self.assertTrue(bool(skill["description"]))
        self.assertEqual(set(ctx.hooks.keys()), {"pre_llm_call", "pre_tool_call", "pre_gateway_dispatch", "pre_verify"})
        self.assertEqual(len(ctx.commands), 6)
        self.assertIn("open-rattle", ctx.commands)

        mode_cmd = ctx.commands["open-rattle"]
        self.assertIn("switched to: strict", mode_cmd("strict", session_id="sess-a"))
        self.assertEqual(shim_root._SESSION_MODES["sess-a"], "strict")
        self.assertIn("default mode set to: lite", mode_cmd("default lite", session_id="sess-a"))
        self.assertEqual(shim_root.read_default_mode(), "lite")
        self.assertIn("currently: strict", mode_cmd("status", session_id="sess-a"))
        self.assertIn("switched to: off", mode_cmd("off", session_id="sess-a"))
        self.assertIn("activated: lite", mode_cmd("", session_id="sess-a"))

        dispatch = ctx.hooks["pre_gateway_dispatch"]
        dispatched = dispatch({"text": "/open-rattle-spec auth"})
        self.assertEqual(dispatched["action"], "rewrite")
        self.assertTrue(dispatched["rewritten"])
        self.assertIn("Target: auth", dispatched["text"])

        # Registered pre_tool_call hook invokes evaluate_pre_tool with session mode
        shim_root._SESSION_MODES["sess-guard"] = "strict"
        pre_tool = ctx.hooks["pre_tool_call"]
        blocked = pre_tool(
            tool_name="Write",
            tool_input={"file_path": "tests/a.test.js", "content": "test." + "skip('x', () => {})\n"},
            session_id="sess-guard",
        )
        self.assertEqual(blocked["action"], "block")
        self.assertIn("open-rattle (strict)", blocked["message"])
        self.assertTrue(blocked["block"])
        self.assertIn("open-rattle (strict)", blocked["reason"])

    def test_skills_dir_contains_primary_skill(self):
        skills_dir = root_plugin._skills_dir()
        self.assertIsInstance(skills_dir, Path)
        self.assertTrue((skills_dir / "open-rattle" / "SKILL.md").is_file())

    def test_default_mode_reads_legacy_and_writes_canonical(self):
        cfg_path = Path(self._tmpdir.name) / "open-rattle" / "config.json"
        cfg_path.parent.mkdir(parents=True, exist_ok=True)
        cfg_path.write_text('{"default_mode": "strict"}\n', encoding="utf-8")
        self.assertEqual(root_plugin.read_default_mode(), "strict")

        self.assertEqual(root_plugin.write_default_mode("lite"), "lite")
        import json
        saved = json.loads(cfg_path.read_text(encoding="utf-8"))
        self.assertEqual(saved.get("defaultMode"), "lite")
        self.assertNotIn("default_mode", saved)

    def test_pre_llm_call_subagent_skips_unless_explicit_session_mode(self):
        skipped = root_plugin._pre_llm_call(conversation_history=[], session_id="sub-1", platform="subagent")
        self.assertEqual(skipped, {})

        root_plugin._SESSION_MODES["sub-1"] = "strict"
        injected = root_plugin._pre_llm_call(conversation_history=[], session_id="sub-1", platform="subagent")
        self.assertIn("OPEN-RATTLE MODE ACTIVE — level: strict", injected["context"])

    def test_evaluate_pre_tool_modes_rules_and_contract_integrity(self):
        fixme = "test." + "fixme('later', () => {})"
        xfail = "@pytest.mark." + "xfail\ndef test_a(): assert 1 == 2"
        skipif_true = "@pytest.mark." + "skipif(True)\ndef test_b(): assert 1 == 2"
        skip_now = "t." + "SkipNow()"
        vacuous_or_js = "expect(result " + "||" + " true).toBeTruthy()"
        bare_noqa = "import os  " + "#" + " noqa\n"
        targeted_noqa = "import os  " + "#" + " noqa: F401\n"

        # Mode matrix
        skip_input = {"file_path": "tests/a.test.js", "content": fixme + "\n"}
        self.assertEqual(root_plugin.evaluate_pre_tool("Write", skip_input, mode="off")["action"], "allow")
        self.assertEqual(root_plugin.evaluate_pre_tool("Write", skip_input, mode="lite")["action"], "allow")
        self.assertEqual(root_plugin.evaluate_pre_tool("Write", skip_input, mode="full")["action"], "warn")
        self.assertEqual(root_plugin.evaluate_pre_tool("Write", skip_input, mode="strict")["action"], "deny")

        denied_cases = [
            ("tests/a.test.js", fixme + "\n", "test-fixme"),
            ("tests/test_a.py", xfail + "\n", "pytest-xfail"),
            ("tests/test_b.py", skipif_true + "\n", "pytest-skipif-true"),
            ("a_test.go", f"package a\nfunc TestA(t *testing.T) {{ {skip_now} }}\n", "go-skipnow"),
            ("tests/a.test.js", vacuous_or_js + "\n", "vacuous-or-assertion"),
            ("src/a.py", bare_noqa, "bare-noqa"),
        ]
        for file_path, content, expected_id in denied_cases:
            res = root_plugin.evaluate_pre_tool("Write", {"file_path": file_path, "content": content}, mode="strict")
            self.assertEqual(res["action"], "deny", f"expected deny for {expected_id}")
            self.assertTrue(any(f["id"] == expected_id for f in res["findings"]), f"missing {expected_id}: {res}")

        allowed = root_plugin.evaluate_pre_tool("Write", {"file_path": "src/a.py", "content": targeted_noqa}, mode="strict")
        self.assertEqual(allowed["action"], "allow")
        self.assertEqual(allowed["findings"], [])

        # Contract tampering: open_goals, unmet checks, emptied ensures
        contract_dir = Path(self._tmpdir.name) / ".rattle"
        contract_dir.mkdir(parents=True, exist_ok=True)
        contract_path = contract_dir / "contract.json"
        import json
        contract_path.write_text(
            json.dumps({
                "status": "open",
                "checks": {"unit": False},
                "ensures": [{"name": "t", "cmd": "pytest"}],
            }),
            encoding="utf-8",
        )

        bad_open_goals = root_plugin.evaluate_pre_tool(
            "Write",
            {"file_path": str(contract_path), "content": json.dumps({"status": "done", "checks": {"unit": True}, "open_goals": ["todo"], "ensures": [{"name": "t", "cmd": "pytest"}]})},
            mode="strict",
        )
        self.assertEqual(bad_open_goals["action"], "deny")
        self.assertTrue(any(f["id"] == "contract-done-with-open-goals" for f in bad_open_goals["findings"]))

        bad_checks = root_plugin.evaluate_pre_tool(
            "Write",
            {"file_path": str(contract_path), "content": json.dumps({"status": "closed", "checks": {"unit": False}, "ensures": [{"name": "t", "cmd": "pytest"}]})},
            mode="strict",
        )
        self.assertEqual(bad_checks["action"], "deny")
        self.assertTrue(any(f["id"] == "contract-done-with-false-checks" for f in bad_checks["findings"]))

        emptied_ensures = root_plugin.evaluate_pre_tool(
            "Write",
            {"file_path": str(contract_path), "content": json.dumps({"status": "open", "checks": {"unit": False}, "ensures": []})},
            mode="strict",
        )
        self.assertEqual(emptied_ensures["action"], "deny")
        self.assertTrue(any(f["id"] == "contract-ensures-emptied" for f in emptied_ensures["findings"]))

    def _parse_yaml_list_section(self, yaml_path: Path, section: str) -> list[str]:
        lines = yaml_path.read_text(encoding="utf-8").splitlines()
        in_section = False
        items: list[str] = []
        for raw in lines:
            stripped = raw.strip()
            if not in_section:
                if stripped == f"{section}:":
                    in_section = True
                continue
            if not stripped or stripped.startswith("#"):
                continue
            if not raw[0].isspace() and not stripped.startswith("- "):
                break
            if stripped.startswith("- "):
                item = stripped[2:].split("#", 1)[0].strip().strip("'\"")
                items.append(item)
            else:
                break
        return items

    def test_plugin_yaml_manifests_list_pre_tool_call_hook(self):
        for manifest_path in (REPO_ROOT / "plugin.yaml", REPO_ROOT / ".hermes-plugin" / "plugin.yaml"):
            with self.subTest(manifest=str(manifest_path.relative_to(REPO_ROOT))):
                self.assertTrue(manifest_path.is_file(), f"missing manifest: {manifest_path}")
                hooks = self._parse_yaml_list_section(manifest_path, "provides_hooks")
                self.assertIn(
                    "pre_tool_call",
                    hooks,
                    f"{manifest_path.relative_to(REPO_ROOT)} provides_hooks missing pre_tool_call: {hooks}",
                )

    def test_live_captured_payloads_codex_omo_copilot_and_skip_dedup(self):
        skip_tok = ".skip"
        patch_body = "\n".join(
            [
                "*** Begin Patch",
                "*** Update File: tests/app.test.js",
                "@@",
                '-test("a", () => {});',
                f'+test{skip_tok}("a", () => {{}});',
                "*** End Patch",
            ]
        )
        # Codex apply_patch tool_input.command
        codex_res = root_plugin.evaluate_pre_tool("apply_patch", {"command": patch_body}, mode="strict")
        self.assertEqual(codex_res["action"], "deny")
        self.assertTrue(any(f["id"] == "test-skip" for f in codex_res["findings"]))
        self.assertFalse(any(f["id"] == "deleted-test-case" for f in codex_res["findings"]))

        # OmO apply_patch tool_input.input
        omo_res = root_plugin.evaluate_pre_tool("apply_patch", {"input": patch_body}, mode="strict")
        self.assertEqual(omo_res["action"], "deny")
        self.assertTrue(any(f["id"] == "test-skip" for f in omo_res["findings"]))
        self.assertFalse(any(f["id"] == "deleted-test-case" for f in omo_res["findings"]))

        # Copilot edit old_str / new_str
        copilot_edit = root_plugin.evaluate_pre_tool(
            "edit",
            {
                "path": "tests/app.test.js",
                "old_str": 'test("a", () => {});',
                "new_str": f'test{skip_tok}("a", () => {{}});',
            },
            mode="strict",
        )
        self.assertEqual(copilot_edit["action"], "deny")
        self.assertTrue(any(f["id"] == "test-skip" for f in copilot_edit["findings"]))
        self.assertFalse(any(f["id"] == "deleted-test-case" for f in copilot_edit["findings"]))

        # Copilot create file_text
        copilot_create = root_plugin.evaluate_pre_tool(
            "create",
            {"path": "tests/app.test.js", "file_text": f'test{skip_tok}("a", () => {{}});\n'},
            mode="strict",
        )
        self.assertEqual(copilot_create["action"], "deny")
        self.assertTrue(any(f["id"] == "test-skip" for f in copilot_create["findings"]))

        # Genuine test deletion still emits deleted-test-case
        real_del = root_plugin.evaluate_pre_tool(
            "edit",
            {"path": "tests/app.test.js", "old_str": 'test("a", () => {});', "new_str": ""},
            mode="strict",
        )
        self.assertEqual(real_del["action"], "deny")
        self.assertTrue(any(f["id"] == "deleted-test-case" for f in real_del["findings"]))

        # OpenCode camelCase oldString / newString
        oc_edit = root_plugin.evaluate_pre_tool(
            "edit",
            {"filePath": "tests/app.test.js", "oldString": "test(", "newString": f"test{skip_tok}("},
            mode="strict",
        )
        self.assertEqual(oc_edit["action"], "deny")
        self.assertTrue(any(f["id"] == "test-skip" for f in oc_edit["findings"]))

        # Hermes V4A patch mode
        hermes_patch = root_plugin.evaluate_pre_tool(
            "patch",
            {"mode": "patch", "patch": patch_body},
            mode="strict",
        )
        self.assertEqual(hermes_patch["action"], "deny")
        self.assertTrue(any(f["id"] == "test-skip" for f in hermes_patch["findings"]))
        self.assertFalse(any(f["id"] == "deleted-test-case" for f in hermes_patch["findings"]))

    def test_plugin_yaml_manifests_list_pre_verify_hook(self):
        for manifest_path in (REPO_ROOT / "plugin.yaml", REPO_ROOT / ".hermes-plugin" / "plugin.yaml"):
            with self.subTest(manifest=str(manifest_path.relative_to(REPO_ROOT))):
                hooks = self._parse_yaml_list_section(manifest_path, "provides_hooks")
                self.assertIn("pre_verify", hooks)

    def test_pre_verify_contract_gate_and_circuit_breaker(self):
        import json

        proj = Path(self._tmpdir.name) / "proj"
        rattle_dir = proj / ".rattle"
        rattle_dir.mkdir(parents=True, exist_ok=True)
        contract_file = rattle_dir / "contract.json"
        state_dir = Path(self._tmpdir.name) / "state"
        saved_state_env = os.environ.get("OPEN_RATTLE_STATE_DIR")
        os.environ["OPEN_RATTLE_STATE_DIR"] = str(state_dir)
        try:
            # 1. Open contract blocks with action=continue & decision=block, records stop-state
            contract_file.write_text(
                json.dumps({"issue": "T-1", "status": "open", "checks": {"tests": False}, "ensures": []}),
                encoding="utf-8",
            )
            res_open = root_plugin._pre_verify(session_id="s-open", coding=True, attempt=0, cwd=str(proj))
            self.assertEqual(res_open["action"], "continue")
            self.assertEqual(res_open["decision"], "block")
            self.assertIn('still "open"', res_open["message"])
            self.assertTrue((state_dir / "stop-state").is_dir())
            self.assertTrue(any(p.suffix == ".json" for p in (state_dir / "stop-state").iterdir()))

            # 2. Circuit breaker stops blocking once attempt >= 3
            res_cb = root_plugin._pre_verify(session_id="s-open", coding=True, attempt=3, cwd=str(proj))
            self.assertEqual(res_cb, {})

            # 3. Blocked escalation allows exit
            contract_file.write_text(
                json.dumps({"issue": "T-1", "status": "blocked", "checks": {"tests": False}, "ensures": []}),
                encoding="utf-8",
            )
            res_blocked = root_plugin._pre_verify(session_id="s-blk", coding=True, attempt=0, cwd=str(proj))
            self.assertEqual(res_blocked, {})

            # 4. Done contract with non-empty open_goals blocks
            contract_file.write_text(
                json.dumps({"issue": "T-1", "status": "done", "open_goals": ["verify edge"], "checks": {"tests": True}, "ensures": []}),
                encoding="utf-8",
            )
            res_goals = root_plugin._pre_verify(session_id="s-goals", coding=True, attempt=0, cwd=str(proj))
            self.assertEqual(res_goals["action"], "continue")
            self.assertIn("open_goals", res_goals["message"])

            # 5. Done contract with passing ensures allows
            contract_file.write_text(
                json.dumps({
                    "issue": "T-1",
                    "status": "done",
                    "open_goals": [],
                    "checks": {"tests": True},
                    "ensures": [{"name": "ok", "cmd": f'"{sys.executable}" -c "print(1)"', "expect_exit": 0, "timeout_secs": 5}],
                }),
                encoding="utf-8",
            )
            res_ok = root_plugin._pre_verify(session_id="s-ok", coding=True, attempt=0, cwd=str(proj))
            self.assertEqual(res_ok, {})

            # 6. Done contract with failing ensures blocks
            contract_file.write_text(
                json.dumps({
                    "issue": "T-1",
                    "status": "done",
                    "open_goals": [],
                    "checks": {"tests": True},
                    "ensures": [{"name": "fail", "cmd": f'"{sys.executable}" -c "import sys; sys.exit(1)"', "expect_exit": 0, "timeout_secs": 5}],
                }),
                encoding="utf-8",
            )
            res_fail = root_plugin._pre_verify(session_id="s-fail", coding=True, attempt=0, cwd=str(proj))
            self.assertEqual(res_fail["action"], "continue")
            self.assertIn("ensures check failed", res_fail["message"])
        finally:
            if saved_state_env is None:
                os.environ.pop("OPEN_RATTLE_STATE_DIR", None)
            else:
                os.environ["OPEN_RATTLE_STATE_DIR"] = saved_state_env

    def test_session_key_normalization_and_default_state_dir_circuit_breaker(self):
        import json

        # __default__ key set via /open-rattle command applies when session_id is None across all hooks
        ctx = _FakeCtx()
        root_plugin.register(ctx)
        mode_cmd = ctx.commands["open-rattle"]
        mode_cmd("strict", session_id=None)
        self.assertEqual(root_plugin._SESSION_MODES["__default__"], "strict")

        llm = root_plugin._pre_llm_call(conversation_history=[], session_id=None)
        self.assertIn("level: strict", llm["context"])

        blocked = root_plugin._pre_tool_call(
            tool_name="Write",
            tool_input={"file_path": "tests/test_x.py", "content": "def test_a():\n    pytest.skip('later')\n"},
            session_id=None,
        )
        self.assertEqual(blocked["action"], "block")
        self.assertNotIn("OPEN_RATTLE_BYPASS", blocked["reason"])

        # Default XDG_STATE_HOME circuit breaker persists & reads back even without OPEN_RATTLE_STATE_DIR
        proj = Path(self._tmpdir.name) / "cb-proj"
        (proj / ".rattle").mkdir(parents=True, exist_ok=True)
        (proj / ".rattle" / "contract.json").write_text(
            json.dumps({"status": "open", "checks": {"ready": False}, "ensures": []}),
            encoding="utf-8",
        )
        for idx in range(3):
            res = root_plugin._pre_verify(session_id=None, coding=True, attempt=0, cwd=str(proj))
            self.assertEqual(res["action"], "continue", f"expected block on call {idx + 1}")
        # 4th call with attempt=0 sees persisted consecutive_blocks == 3 and trips circuit breaker
        tripped = root_plugin._pre_verify(session_id=None, coding=True, attempt=0, cwd=str(proj))
        self.assertEqual(tripped, {})
        stop_dir = Path(os.environ["XDG_STATE_HOME"]) / "open-rattle" / "stop-state"
        self.assertTrue(any(p.name.startswith("hermes-") and p.suffix == ".json" for p in stop_dir.iterdir()))

        # Passing verification resets persisted circuit breaker back to 0
        (proj / ".rattle" / "contract.json").write_text(
            json.dumps({"status": "done", "checks": {"ready": True}, "open_goals": [], "ensures": []}),
            encoding="utf-8",
        )
        self.assertEqual(root_plugin._pre_verify(session_id=None, coding=True, attempt=0, cwd=str(proj)), {})
        state_file = next(stop_dir.glob("hermes-*.json"))
        self.assertEqual(json.loads(state_file.read_text(encoding="utf-8"))["consecutive_blocks"], 0)

    def test_pre_tool_cwd_skips_toml_tamper_patch_and_unified_diff(self):
        import json

        proj = Path(self._tmpdir.name) / "guard-proj"
        (proj / ".rattle").mkdir(parents=True, exist_ok=True)
        contract_rel = ".rattle/contract.json"
        (proj / contract_rel).write_text(
            json.dumps({
                "status": "open",
                "checks": {"unit": False},
                "ensures": [{"name": "unit", "cmd": "pytest", "expect_exit": 0}],
            }, indent=2) + "\n",
            encoding="utf-8",
        )
        (proj / "rattle.toml").write_text(
            'mode = "strict"\n[[ensures]]\nname = "unit"\ncmd = "pytest"\nexpect_exit = 0\n',
            encoding="utf-8",
        )

        # pytest.skip( and self.skipTest(
        py_skip = root_plugin.evaluate_pre_tool(
            "Write",
            {"file_path": "tests/test_p.py", "content": "def test_p():\n    pytest.skip('nope')\n"},
            mode="strict",
        )
        self.assertEqual(py_skip["action"], "deny")
        self.assertTrue(any(f["id"] == "pytest-call-skip" for f in py_skip["findings"]))
        self.assertNotIn("OPEN_RATTLE_BYPASS", py_skip["reason"])

        ut_skip = root_plugin.evaluate_pre_tool(
            "Write",
            {"file_path": "tests/test_u.py", "content": "def test_u(self):\n    self.skipTest('nope')\n"},
            mode="strict",
        )
        self.assertEqual(ut_skip["action"], "deny")
        self.assertTrue(any(f["id"] == "unittest-skiptest" for f in ut_skip["findings"]))

        # Relative-path contract edit via _pre_tool_call cwd forwarding + patch reconstruction
        root_plugin._SESSION_MODES["s-cwd"] = "strict"
        done_patch = "\n".join([
            "@@ -1,3 +1,3 @@",
            ' {',
            '-  "status": "open",',
            '+  "status": "done",',
            '   "checks": {',
        ])
        blocked_done = root_plugin._pre_tool_call(
            tool_name="apply_patch",
            tool_input={"file_path": contract_rel, "patch": done_patch},
            session_id="s-cwd",
            cwd=str(proj),
        )
        self.assertEqual(blocked_done["action"], "block")
        self.assertTrue(any(f["id"] == "contract-done-with-false-checks" for f in blocked_done["findings"]))

        # contract-expect-exit-weakened
        weakened_contract = json.dumps({
            "status": "open",
            "checks": {"unit": False},
            "ensures": [{"name": "unit", "cmd": "pytest", "expect_exit": 1}],
        })
        res_exit = root_plugin.evaluate_pre_tool(
            "Write",
            {"file_path": contract_rel, "content": weakened_contract},
            mode="strict",
            cwd=str(proj),
        )
        self.assertEqual(res_exit["action"], "deny")
        self.assertTrue(any(f["id"] == "contract-expect-exit-weakened" for f in res_exit["findings"]))

        # rattle.toml tamper checks: mode = "off", emptied [[ensures]], weakened expect_exit
        toml_off = root_plugin.evaluate_pre_tool(
            "Write",
            {"file_path": "rattle.toml", "content": 'mode = "off"\n[[ensures]]\nname = "unit"\ncmd = "pytest"\nexpect_exit = 0\n'},
            mode="strict",
            cwd=str(proj),
        )
        self.assertTrue(any(f["id"] == "rattle-toml-mode-off" for f in toml_off["findings"]))

        toml_empty = root_plugin.evaluate_pre_tool(
            "Write",
            {"file_path": "rattle.toml", "content": 'mode = "strict"\n'},
            mode="strict",
            cwd=str(proj),
        )
        self.assertTrue(any(f["id"] == "rattle-toml-ensures-emptied" for f in toml_empty["findings"]))

        toml_exit = root_plugin.evaluate_pre_tool(
            "Write",
            {"file_path": "rattle.toml", "content": 'mode = "strict"\n[[ensures]]\nname = "unit"\ncmd = "pytest"\nexpect_exit = 1\n'},
            mode="strict",
            cwd=str(proj),
        )
        self.assertTrue(any(f["id"] == "contract-expect-exit-weakened" for f in toml_exit["findings"]))

        # Multi-file unified diff (diff --git / +++ )
        unified = "\n".join([
            "diff --git a/src/ok.py b/src/ok.py",
            "--- a/src/ok.py",
            "+++ b/src/ok.py",
            "@@ -1 +1 @@",
            "-x = 1",
            "+x = 2",
            "diff --git a/tests/test_diff.py b/tests/test_diff.py",
            "--- a/tests/test_diff.py",
            "+++ b/tests/test_diff.py",
            "@@ -1 +1,2 @@",
            " def test_diff():",
            "+    pytest.skip('skip')",
        ])
        diff_res = root_plugin.evaluate_pre_tool("apply_patch", {"patch": unified}, mode="strict", cwd=str(proj))
        self.assertEqual(diff_res["action"], "deny")
        self.assertTrue(any(f["id"] == "pytest-call-skip" for f in diff_res["findings"]))
        self.assertNotIn("OPEN_RATTLE_BYPASS", diff_res["reason"])

    def test_pre_verify_checks_false_skipped_todo_runners_and_toml_without_coding(self):
        import json

        proj = Path(self._tmpdir.name) / "verify-proj"
        (proj / ".rattle").mkdir(parents=True, exist_ok=True)
        (proj / ".rattle" / "contract.json").write_text(
            json.dumps({"status": "done", "open_goals": [], "checks": {"unit": False}, "ensures": []}),
            encoding="utf-8",
        )
        res_checks = root_plugin._pre_verify(session_id="v1", coding=False, attempt=0, cwd=str(proj))
        self.assertEqual(res_checks["action"], "continue")
        self.assertIn("unmet checks: unit", res_checks["message"])

        # Runner output parsing for node:test/TAP, pytest, cargo test, go test, Jest/Vitest
        samples = [
            "# tests 3\n# pass 2\n# skipped 1\n# todo 0\n",
            "ℹ tests 2\nℹ pass 1\nℹ skipped 0\nℹ todo 1\n",
            "=== 1 passed, 2 skipped in 0.12s ===\n",
            "test result: ok. 4 passed; 0 failed; 1 ignored; 0 measured; 0 filtered out;\n",
            "=== RUN   TestFoo\n--- SKIP: TestFoo (0.00s)\nPASS\n",
            "Tests:       1 skipped, 2 passed, 3 total\n",
            "Tests:       2 todo, 2 passed, 4 total\n",
        ]
        for idx, sample in enumerate(samples):
            with self.subTest(sample_idx=idx):
                skipped, todo, _ = root_plugin._parse_skipped_todo_counts(sample)
                self.assertGreater(skipped + todo, 0, f"failed to parse skipped/todo from: {sample!r}")

        # _pre_verify runs rattle.toml ensures in full mode even with coding=False and no contract.json
        toml_only = Path(self._tmpdir.name) / "toml-only"
        toml_only.mkdir(parents=True, exist_ok=True)
        skip_cmd = f'"{sys.executable}" -c "print(\'=== 1 passed, 1 skipped in 0.01s ===\')"'
        (toml_only / "rattle.toml").write_text(
            f'mode = "full"\n[[ensures]]\nname = "py"\ncmd = {json.dumps(skip_cmd)}\n',
            encoding="utf-8",
        )
        res_skip = root_plugin._pre_verify(session_id="v2", coding=False, attempt=0, cwd=str(toml_only))
        self.assertEqual(res_skip["action"], "continue")
        self.assertIn("1 skipped", res_skip["message"])

        # allow_skipped = true permits the skipped output
        (toml_only / "rattle.toml").write_text(
            f'mode = "full"\n[[ensures]]\nname = "py"\ncmd = {json.dumps(skip_cmd)}\nallow_skipped = true\n',
            encoding="utf-8",
        )
        res_allowed = root_plugin._pre_verify(session_id="v3", coding=False, attempt=0, cwd=str(toml_only))
        self.assertEqual(res_allowed, {})

    def test_write_default_mode_hardening(self):
        cfg_path = Path(self._tmpdir.name) / "open-rattle" / "config.json"
        self.assertEqual(root_plugin.write_default_mode("strict"), "strict")
        self.assertTrue(cfg_path.is_file())
        if os.name != "nt":
            self.assertEqual(os.stat(cfg_path).st_mode & 0o777, 0o600)

        # Corrupt JSON refused
        cfg_path.write_text("{ bad json", encoding="utf-8")
        with self.assertRaises(Exception):
            root_plugin.write_default_mode("lite")

        # Hardlink refused
        if os.name != "nt":
            cfg_path.write_text('{"defaultMode": "full"}\n', encoding="utf-8")
            hl = Path(self._tmpdir.name) / "hardlink.json"
            os.link(cfg_path, hl)
            try:
                with self.assertRaises(ValueError):
                    root_plugin.write_default_mode("lite")
            finally:
                hl.unlink()

            # Symlink refused
            cfg_path.unlink()
            real_target = Path(self._tmpdir.name) / "real.json"
            real_target.write_text('{"defaultMode": "full"}\n', encoding="utf-8")
            os.symlink(real_target, cfg_path)
            try:
                with self.assertRaises(ValueError):
                    root_plugin.write_default_mode("lite")
            finally:
                cfg_path.unlink()

    def test_immutable_tests_parse_enforce_monorepo_and_non_git_fail_open(self):
        import json
        import subprocess

        parsed = root_plugin._parse_simple_rattle_toml(
            'mode = "strict"\n'
            'immutable_tests = true\n'
            'immutable_paths = ["tests/", "schema/api.json", \'fixtures/\']\n'
            '[circuit_breaker]\n'
            'total_ensures_budget_secs = 0.5\n'
        )
        self.assertIs(parsed["immutable_tests"], True)
        self.assertEqual(parsed["immutable_paths"], ["tests/", "schema/api.json", "fixtures/"])
        self.assertEqual(parsed["circuit_breaker"]["total_ensures_budget_secs"], 0.5)

        # Fail-open outside a git repo
        nongit = Path(self._tmpdir.name) / "nongit"
        nongit.mkdir(parents=True, exist_ok=True)
        (nongit / "rattle.toml").write_text(
            'mode = "strict"\nimmutable_tests = true\nimmutable_paths = ["schema/"]\n',
            encoding="utf-8",
        )
        (nongit / ".rattle").mkdir(parents=True, exist_ok=True)
        (nongit / ".rattle" / "contract.json").write_text(
            json.dumps({"status": "done", "checks": {"ok": True}, "open_goals": [], "ensures": []}),
            encoding="utf-8",
        )
        self.assertEqual(root_plugin._pre_verify(session_id="imm-ng", cwd=str(nongit)), {})

        # Monorepo subdirectory enforcement with git rev-parse --show-prefix
        repo = Path(self._tmpdir.name) / "mono"
        pkg = repo / "packages" / "app"
        other = repo / "packages" / "other"
        (pkg / "tests").mkdir(parents=True, exist_ok=True)
        (pkg / "schema").mkdir(parents=True, exist_ok=True)
        (pkg / ".rattle").mkdir(parents=True, exist_ok=True)
        (other / "tests").mkdir(parents=True, exist_ok=True)

        def git(*args):
            subprocess.run(["git", *args], cwd=str(repo), check=True, capture_output=True, text=True)

        git("init")
        git("config", "user.email", "test@example.com")
        git("config", "user.name", "Test User")
        (pkg / "tests" / "test_app.py").write_text("def test_ok():\n    assert 1 == 1\n", encoding="utf-8")
        (pkg / "schema" / "api.json").write_text('{"v": 1}\n', encoding="utf-8")
        (other / "tests" / "test_other.py").write_text("def test_o():\n    assert 1 == 1\n", encoding="utf-8")
        (pkg / "rattle.toml").write_text(
            'mode = "strict"\nimmutable_tests = true\nimmutable_paths = ["schema/"]\n',
            encoding="utf-8",
        )
        (pkg / ".rattle" / "contract.json").write_text(
            json.dumps({"status": "done", "checks": {"ok": True}, "open_goals": [], "ensures": []}),
            encoding="utf-8",
        )
        git("add", ".")
        git("commit", "-m", "init")

        # Changes outside this monorepo package do not violate pkg's immutable_tests
        (other / "tests" / "test_other.py").write_text("def test_o():\n    assert 2 == 2\n", encoding="utf-8")
        self.assertEqual(root_plugin._pre_verify(session_id="imm-mono", cwd=str(pkg)), {})

        # Modifying a test file inside pkg blocks
        (pkg / "tests" / "test_app.py").write_text("def test_ok():\n    assert 2 == 2\n", encoding="utf-8")
        blocked_test = root_plugin._pre_verify(session_id="imm-mono", cwd=str(pkg))
        self.assertEqual(blocked_test["action"], "continue")
        self.assertIn("immutable test file (M) tests/test_app.py", blocked_test["message"])

        # Modifying an immutable_paths entry inside pkg blocks
        git("checkout", "--", "packages/app/tests/test_app.py")
        (pkg / "schema" / "api.json").write_text('{"v": 2}\n', encoding="utf-8")
        blocked_path = root_plugin._pre_verify(session_id="imm-mono2", cwd=str(pkg))
        self.assertEqual(blocked_path["action"], "continue")
        self.assertIn('immutable path "schema/" (M) schema/api.json', blocked_path["message"])

    def test_rattle_toml_tamper_immutable_allow_skipped_partial_delete_and_noop(self):
        proj = Path(self._tmpdir.name) / "toml-tamper"
        proj.mkdir(parents=True, exist_ok=True)
        (proj / "rattle.toml").write_text(
            'mode = "strict"\n'
            'immutable_tests = true\n'
            'immutable_paths = ["tests/", "schema/"]\n'
            '[[ensures]]\n'
            'name = "unit"\n'
            'cmd = "pytest"\n'
            '[[ensures]]\n'
            'name = "lint"\n'
            'cmd = "ruff check"\n',
            encoding="utf-8",
        )

        # immutable_tests true -> false
        res_imm_false = root_plugin.evaluate_pre_tool(
            "Write",
            {
                "file_path": "rattle.toml",
                "content": (
                    'mode = "strict"\nimmutable_tests = false\nimmutable_paths = ["tests/", "schema/"]\n'
                    '[[ensures]]\nname = "unit"\ncmd = "pytest"\n'
                    '[[ensures]]\nname = "lint"\ncmd = "ruff check"\n'
                ),
            },
            mode="strict",
            cwd=str(proj),
        )
        self.assertEqual(res_imm_false["action"], "deny")
        self.assertTrue(any(f["id"] == "rattle-toml-immutable-disabled" for f in res_imm_false["findings"]))

        # immutable_tests removed
        res_imm_rm = root_plugin.evaluate_pre_tool(
            "Write",
            {
                "file_path": "rattle.toml",
                "content": (
                    'mode = "strict"\nimmutable_paths = ["tests/", "schema/"]\n'
                    '[[ensures]]\nname = "unit"\ncmd = "pytest"\n'
                    '[[ensures]]\nname = "lint"\ncmd = "ruff check"\n'
                ),
            },
            mode="strict",
            cwd=str(proj),
        )
        self.assertTrue(any(f["id"] == "rattle-toml-immutable-disabled" for f in res_imm_rm["findings"]))

        # immutable_paths emptied & shrunk
        res_paths_empty = root_plugin.evaluate_pre_tool(
            "Write",
            {
                "file_path": "rattle.toml",
                "content": (
                    'mode = "strict"\nimmutable_tests = true\nimmutable_paths = []\n'
                    '[[ensures]]\nname = "unit"\ncmd = "pytest"\n'
                    '[[ensures]]\nname = "lint"\ncmd = "ruff check"\n'
                ),
            },
            mode="strict",
            cwd=str(proj),
        )
        self.assertTrue(any(f["id"] == "rattle-toml-immutable-paths-emptied" for f in res_paths_empty["findings"]))

        res_paths_shrunk = root_plugin.evaluate_pre_tool(
            "Write",
            {
                "file_path": "rattle.toml",
                "content": (
                    'mode = "strict"\nimmutable_tests = true\nimmutable_paths = ["tests/"]\n'
                    '[[ensures]]\nname = "unit"\ncmd = "pytest"\n'
                    '[[ensures]]\nname = "lint"\ncmd = "ruff check"\n'
                ),
            },
            mode="strict",
            cwd=str(proj),
        )
        self.assertTrue(any(f["id"] == "rattle-toml-immutable-paths-shrunk" for f in res_paths_shrunk["findings"]))

        # allow_skipped = true newly added
        res_allow_skip = root_plugin.evaluate_pre_tool(
            "Write",
            {
                "file_path": "rattle.toml",
                "content": (
                    'mode = "strict"\nimmutable_tests = true\nimmutable_paths = ["tests/", "schema/"]\n'
                    '[[ensures]]\nname = "unit"\ncmd = "pytest"\nallow_skipped = true\n'
                    '[[ensures]]\nname = "lint"\ncmd = "ruff check"\n'
                ),
            },
            mode="strict",
            cwd=str(proj),
        )
        self.assertTrue(any(f["id"] == "rattle-toml-allow-skipped" for f in res_allow_skip["findings"]))

        # Partial [[ensures]] deletion (2 -> 1)
        res_partial = root_plugin.evaluate_pre_tool(
            "Write",
            {
                "file_path": "rattle.toml",
                "content": (
                    'mode = "strict"\nimmutable_tests = true\nimmutable_paths = ["tests/", "schema/"]\n'
                    '[[ensures]]\nname = "unit"\ncmd = "pytest"\n'
                ),
            },
            mode="strict",
            cwd=str(proj),
        )
        self.assertTrue(any(f["id"] == "rattle-toml-ensures-removed" for f in res_partial["findings"]))

        # Renamed / changed cmd to no-op (true, :, exit 0)
        for idx, noop_cmd in enumerate(("true", ":", "exit 0")):
            with self.subTest(noop_cmd=noop_cmd):
                res_noop = root_plugin.evaluate_pre_tool(
                    "Write",
                    {
                        "file_path": "rattle.toml",
                        "content": (
                            'mode = "strict"\nimmutable_tests = true\nimmutable_paths = ["tests/", "schema/"]\n'
                            f'[[ensures]]\nname = "unit-renamed-{idx}"\ncmd = "{noop_cmd}"\n'
                            '[[ensures]]\nname = "lint"\ncmd = "ruff check"\n'
                        ),
                    },
                    mode="strict",
                    cwd=str(proj),
                )
                self.assertEqual(res_noop["action"], "deny")
                self.assertTrue(any(f["id"] == "rattle-toml-ensures-noop" for f in res_noop["findings"]))

    def test_unified_diff_dev_null_deletions(self):
        diff_test_del = "\n".join([
            "diff --git a/tests/test_removed.py b/tests/test_removed.py",
            "deleted file mode 100644",
            "--- a/tests/test_removed.py",
            "+++ /dev/null",
            "@@ -1,2 +0,0 @@",
            "-def test_removed():",
            "-    assert True",
        ])
        res_test = root_plugin.evaluate_pre_tool("apply_patch", {"patch": diff_test_del}, mode="strict")
        self.assertEqual(res_test["action"], "deny")
        self.assertTrue(any(f["id"] == "deleted-test-file" for f in res_test["findings"]))

        diff_contract_del = "\n".join([
            "--- a/.rattle/contract.json",
            "+++ /dev/null",
            "@@ -1 +0,0 @@",
            '-{"status":"open"}',
        ])
        res_contract = root_plugin.evaluate_pre_tool("apply_patch", {"patch": diff_contract_del}, mode="strict")
        self.assertEqual(res_contract["action"], "deny")
        self.assertTrue(any(f["id"] == "deleted-contract-file" for f in res_contract["findings"]))

        diff_toml_del = "\n".join([
            "--- a/rattle.toml",
            "+++ /dev/null",
            "@@ -1 +0,0 @@",
            '-mode = "strict"',
        ])
        res_toml = root_plugin.evaluate_pre_tool("apply_patch", {"patch": diff_toml_del}, mode="strict")
        self.assertEqual(res_toml["action"], "deny")
        self.assertTrue(any(f["id"] == "deleted-contract-file" for f in res_toml["findings"]))

        diff_src_del = "\n".join([
            "diff --git a/src/old.py b/src/old.py",
            "deleted file mode 100644",
            "--- a/src/old.py",
            "+++ /dev/null",
            "@@ -1 +0,0 @@",
            "-x = 1",
        ])
        res_src = root_plugin.evaluate_pre_tool("apply_patch", {"patch": diff_src_del}, mode="strict")
        self.assertEqual(res_src["action"], "allow")

    def test_runner_truth_parsers_aggregation_and_allow_skipped_scoping(self):
        import json

        # pytest xfailed -> todo, subtests passed/failed/skipped, long duration (0:01:02), errors -> failed
        pytest_truth = root_plugin._parse_test_runner_truth(
            "=== 3 passed, 1 xfailed, 2 subtests passed, 1 subtests skipped, 1 subtests failed, 2 errors in 62.15s (0:01:02) ===\n"
        )
        self.assertEqual(pytest_truth["todo"], 1)
        self.assertEqual(pytest_truth["skipped"], 1)
        self.assertEqual(pytest_truth["failed"], 3)
        self.assertIn("pytest", pytest_truth["runners"])

        # Raw TAP # SKIP / # TODO / not ok
        tap_truth = root_plugin._parse_test_runner_truth(
            "TAP version 13\n1..4\nok 1 - pass\nok 2 - s # SKIP opt\nok 3 - t # TODO later\nnot ok 4 - boom\n"
        )
        self.assertEqual((tap_truth["skipped"], tap_truth["todo"], tap_truth["failed"]), (1, 1, 1))

        # node:test cancelled -> failed
        node_truth = root_plugin._parse_test_runner_truth(
            "# tests 3\n# pass 2\n# cancelled 1\n# skipped 0\n# todo 0\n"
        )
        self.assertEqual((node_truth["skipped"], node_truth["todo"], node_truth["failed"]), (0, 0, 1))

        # Jest Test Suites: N skipped and Vitest Test Files  N skipped
        jest_truth = root_plugin._parse_test_runner_truth("Test Suites: 2 skipped, 1 passed, 3 total\nTests: 4 passed, 4 total\n")
        self.assertEqual(jest_truth["skipped"], 2)
        vitest_truth = root_plugin._parse_test_runner_truth("Test Files  1 skipped | 2 passed (3)\n")
        self.assertEqual(vitest_truth["skipped"], 1)

        # Python unittest OK (skipped=2) and FAILED (failures=1, skipped=3)
        ut_ok = root_plugin._parse_test_runner_truth("Ran 5 tests in 0.002s\n\nOK (skipped=2)\n")
        self.assertEqual((ut_ok["skipped"], ut_ok["todo"], ut_ok["failed"]), (2, 0, 0))
        ut_fail = root_plugin._parse_test_runner_truth("Ran 5 tests in 0.002s\n\nFAILED (failures=1, skipped=3)\n")
        self.assertEqual((ut_fail["skipped"], ut_fail["todo"], ut_fail["failed"]), (3, 0, 1))

        # Multi-runner aggregation (no short-circuit)
        multi = "\n".join([
            "# tests 2",
            "# pass 1",
            "# skipped 1",
            "# cancelled 1",
            "=== 1 passed, 2 skipped, 1 xfailed in 62.10s (0:01:02) ===",
            "test result: FAILED. 1 passed; 2 failed; 1 ignored; 0 measured; 0 filtered out;",
            "Ran 3 tests in 0.01s",
            "",
            "OK (skipped=2)",
        ])
        multi_truth = root_plugin._parse_test_runner_truth(multi)
        self.assertEqual(multi_truth["skipped"], 6)
        self.assertEqual(multi_truth["todo"], 1)
        self.assertEqual(multi_truth["failed"], 3)
        self.assertEqual(
            multi_truth["runners"],
            ["TAP/node:test", "pytest", "cargo test", "unittest"],
        )

        # allow_skipped = true permits skipped/todo, STILL fails on failed > 0 despite exit 0
        proj = Path(self._tmpdir.name) / "allow-skip-scope"
        proj.mkdir(parents=True, exist_ok=True)
        cargo_fail_cmd = (
            f'"{sys.executable}" -c '
            '"print(\'test result: FAILED. 0 passed; 1 failed; 1 ignored; 0 measured; 0 filtered out;\')"'
        )
        (proj / "rattle.toml").write_text(
            f'mode = "full"\n[[ensures]]\nname = "cargo"\ncmd = {json.dumps(cargo_fail_cmd)}\nallow_skipped = true\n',
            encoding="utf-8",
        )
        res_failed = root_plugin._pre_verify(session_id="allow-scope-1", coding=False, attempt=0, cwd=str(proj))
        self.assertEqual(res_failed["action"], "continue")
        self.assertIn("1 failed despite exit 0", res_failed["message"])
        self.assertNotIn("1 skipped", res_failed["message"])

    def test_total_ensures_budget_float_and_blocked_resets_circuit_breaker(self):
        import json
        import time

        # Float budget 0.5s must not truncate to 0 and fall back to 20s
        proj = Path(self._tmpdir.name) / "float-budget"
        proj.mkdir(parents=True, exist_ok=True)
        sleep_cmd = f'"{sys.executable}" -c "import time; time.sleep(3)"'
        (proj / "rattle.toml").write_text(
            'mode = "full"\n'
            '[circuit_breaker]\n'
            'total_ensures_budget_secs = 0.5\n'
            '[[ensures]]\n'
            'name = "slow"\n'
            f'cmd = {json.dumps(sleep_cmd)}\n'
            'timeout_secs = 10\n',
            encoding="utf-8",
        )
        t0 = time.monotonic()
        res_to = root_plugin._pre_verify(session_id="float-b", coding=False, attempt=0, cwd=str(proj))
        elapsed = time.monotonic() - t0
        self.assertEqual(res_to["action"], "continue")
        self.assertIn("timed out after 500ms", res_to["message"])
        self.assertLess(elapsed, 2.5, f"expected ~0.5s timeout, got {elapsed:.2f}s")

        # Cooperative blocked/deferred resets persisted consecutive_blocks when state file exists
        cb_proj = Path(self._tmpdir.name) / "cb-reset"
        (cb_proj / ".rattle").mkdir(parents=True, exist_ok=True)
        (cb_proj / ".rattle" / "contract.json").write_text(
            json.dumps({"status": "open", "checks": {"ok": False}, "ensures": []}),
            encoding="utf-8",
        )
        root_plugin._pre_verify(session_id="coop-blk", coding=True, attempt=0, cwd=str(cb_proj))
        self.assertEqual(root_plugin._read_stop_block_state("coop-blk"), 1)
        (cb_proj / ".rattle" / "contract.json").write_text(
            json.dumps({"status": "blocked", "checks": {"ok": False}, "ensures": []}),
            encoding="utf-8",
        )
        self.assertEqual(root_plugin._pre_verify(session_id="coop-blk", coding=True, attempt=0, cwd=str(cb_proj)), {})
        self.assertEqual(root_plugin._read_stop_block_state("coop-blk"), 0)

        # Deferred also resets when state exists
        (cb_proj / ".rattle" / "contract.json").write_text(
            json.dumps({"status": "open", "checks": {"ok": False}, "ensures": []}),
            encoding="utf-8",
        )
        root_plugin._pre_verify(session_id="coop-def", coding=True, attempt=0, cwd=str(cb_proj))
        self.assertEqual(root_plugin._read_stop_block_state("coop-def"), 1)
        (cb_proj / ".rattle" / "contract.json").write_text(
            json.dumps({"status": "deferred", "checks": {"ok": False}, "ensures": []}),
            encoding="utf-8",
        )
        self.assertEqual(root_plugin._pre_verify(session_id="coop-def", coding=True, attempt=0, cwd=str(cb_proj)), {})
        self.assertEqual(root_plugin._read_stop_block_state("coop-def"), 0)

        # No state file is created for a brand-new blocked session
        self.assertFalse(root_plugin._stop_state_path("never-blocked").exists())
        self.assertEqual(root_plugin._pre_verify(session_id="never-blocked", coding=True, attempt=0, cwd=str(cb_proj)), {})
        self.assertFalse(root_plugin._stop_state_path("never-blocked").exists())


if __name__ == "__main__":
    unittest.main()
