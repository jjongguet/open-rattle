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
            "OPEN_RATTLE_DEFAULT_MODE": os.environ.get("OPEN_RATTLE_DEFAULT_MODE"),
        }
        os.environ["XDG_CONFIG_HOME"] = self._tmpdir.name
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
            "SKILL_COMMANDS",
            "filter_skill_body_for_mode",
            "build_injected_context",
            "_pre_llm_call",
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


if __name__ == "__main__":
    unittest.main()
