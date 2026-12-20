use open_rattle::cli::{AgentKind, HookEvent, Mode, Scope};
use open_rattle::config::{EnsureRule, RattleConfig};
use open_rattle::ensures::{evaluate_stop, StopGateInput};
use open_rattle::hook::handle_hook;
use open_rattle::installers::{
    build_doctor_report, install_agent, is_installed, target_path_for, uninstall_agent,
};
use open_rattle::requires::{evaluate_pretool, PreToolInput};
use serde_json::{json, Value};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

static COUNTER: AtomicU64 = AtomicU64::new(0);

struct TempDir(PathBuf);

impl TempDir {
    fn new(label: &str) -> Self {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let seq = COUNTER.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "open-rattle-e2e-{label}-{}-{nanos}-{seq}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        Self(dir)
    }

    fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn bin_path() -> PathBuf {
    PathBuf::from(env!("CARGO_BIN_EXE_open-rattle"))
}

fn run_cli(
    cwd: &Path,
    state_dir: &Path,
    args: &[&str],
    stdin_data: Option<&str>,
) -> (i32, String, String) {
    let mut cmd = Command::new(bin_path());
    cmd.current_dir(cwd)
        .args(args)
        .env("OPEN_RATTLE_STATE_DIR", state_dir)
        .env("OPEN_RATTLE_CONFIG_HOME", state_dir.join("config"))
        .env_remove("OPEN_RATTLE_BYPASS")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if stdin_data.is_some() {
        cmd.stdin(Stdio::piped());
    } else {
        cmd.stdin(Stdio::null());
    }

    let mut child = cmd.spawn().expect("spawn open-rattle");
    if let Some(data) = stdin_data {
        child
            .stdin
            .as_mut()
            .unwrap()
            .write_all(data.as_bytes())
            .expect("write stdin");
    }
    let out = child.wait_with_output().expect("wait open-rattle");
    (
        out.status.code().unwrap_or(-1),
        String::from_utf8_lossy(&out.stdout).into_owned(),
        String::from_utf8_lossy(&out.stderr).into_owned(),
    )
}

fn init_git_repo_with_commit(dir: &Path) {
    let run = |args: &[&str]| {
        let st = Command::new("git")
            .current_dir(dir)
            .args(args)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .unwrap();
        assert!(st.success(), "git {:?} failed", args);
    };
    run(&["init", "-b", "main"]);
    run(&["config", "user.email", "test@example.com"]);
    run(&["config", "user.name", "Test User"]);
    fs::write(dir.join("README.md"), "# test\n").unwrap();
    run(&["add", "README.md"]);
    run(&["commit", "-m", "init"]);
}

#[test]
fn requires_blocks_forbidden_commands_and_avoids_false_positives() {
    let tmp = TempDir::new("requires");
    let home = tmp.path().join("home");
    fs::create_dir_all(&home).unwrap();

    let mut cfg = RattleConfig::default();
    cfg.requires.forbid = vec!["terraform destroy".to_string(), "drop database".to_string()];

    let deny_cases = [
        "rm -rf /",
        "rm -rf /*",
        "rm -rf ~",
        "rm -rf $HOME",
        "rm -rf ${HOME}/*",
        "git push --force origin main",
        "git push -f origin master",
        "git push --force-with-lease origin main",
        "git push origin +HEAD:refs/heads/main",
        "gh pr merge 12 --admin",
        "gh pr merge --admin=true 12",
        "sudo rm -rf /",
        "sh -c \"rm -rf ~\"",
        "terraform destroy -auto-approve",
        "psql -c 'drop database prod'",
    ];

    for cmd in deny_cases {
        let res = evaluate_pretool(
            &PreToolInput {
                tool_name: "Bash".to_string(),
                command: cmd.to_string(),
                file_path: String::new(),
                cwd: tmp.path().to_string_lossy().into_owned(),
                home_dir: Some(home.clone()),
            },
            &cfg,
        );
        assert!(res.is_deny(), "expected DENY for `{cmd}`, got {:?}", res);
    }

    let allow_cases = [
        "echo 'rm -rf /'",
        "echo \"git push --force origin main\"",
        "rg 'gh pr merge --admin' src/",
        "grep -rn 'terraform destroy' docs/",
        "git commit -m 'docs: explain why rm -rf / and gh pr merge --admin are blocked'",
        "gh pr create --title 'safety' --body 'blocks git push --force origin main'",
        "cat <<'EOF'\nrm -rf /\nterraform destroy\ngit push -f origin main\nEOF",
        "git push --force-with-lease origin feat/demo",
        "git status",
        "git pull --ff-only origin main",
        "git fetch origin",
        "git worktree list",
        "git branch -D old-branch",
        "rm -rf /tmp/some-safe-temp-dir",
    ];

    for cmd in allow_cases {
        let res = evaluate_pretool(
            &PreToolInput {
                tool_name: "Bash".to_string(),
                command: cmd.to_string(),
                file_path: String::new(),
                cwd: tmp.path().to_string_lossy().into_owned(),
                home_dir: Some(home.clone()),
            },
            &cfg,
        );
        assert!(!res.is_deny(), "expected ALLOW for `{cmd}`, got {:?}", res);
    }
}

#[test]
fn requires_enforces_worktree_only_and_protected_paths() {
    let tmp = TempDir::new("worktree");
    let repo = tmp.path().join("repo");
    fs::create_dir_all(&repo).unwrap();
    init_git_repo_with_commit(&repo);

    let wt = repo.join(".worktrees").join("feat-1");
    let st = Command::new("git")
        .current_dir(&repo)
        .args([
            "worktree",
            "add",
            "-b",
            "feat-1",
            ".worktrees/feat-1",
            "main",
        ])
        .status()
        .unwrap();
    assert!(st.success());

    let cfg = RattleConfig::default();

    // Direct write on main checkout -> DENY
    let res = evaluate_pretool(
        &PreToolInput {
            tool_name: "write_file".to_string(),
            command: String::new(),
            file_path: repo.join("src/main.rs").to_string_lossy().into_owned(),
            cwd: repo.to_string_lossy().into_owned(),
            home_dir: Some(tmp.path().join("home")),
        },
        &cfg,
    );
    assert!(res.is_deny());
    assert_eq!(res.rule, "worktree_only");

    // Direct git commit on main checkout (via -C and cd) -> DENY
    for cmd in [
        format!("git -C {} commit -m 'bad'", repo.display()),
        format!("cd {} && git commit -m 'bad'", repo.display()),
    ] {
        let res = evaluate_pretool(
            &PreToolInput {
                tool_name: "bash".to_string(),
                command: cmd,
                file_path: String::new(),
                cwd: tmp.path().to_string_lossy().into_owned(),
                home_dir: Some(tmp.path().join("home")),
            },
            &cfg,
        );
        assert!(res.is_deny());
        assert_eq!(res.rule, "worktree_only");
    }

    // Write & commit inside linked .worktrees/ -> ALLOW
    let ok_write = evaluate_pretool(
        &PreToolInput {
            tool_name: "write_file".to_string(),
            command: String::new(),
            file_path: wt.join("src/lib.rs").to_string_lossy().into_owned(),
            cwd: wt.to_string_lossy().into_owned(),
            home_dir: Some(tmp.path().join("home")),
        },
        &cfg,
    );
    assert!(
        !ok_write.is_deny(),
        "expected allow in worktree, got {:?}",
        ok_write
    );

    let ok_commit = evaluate_pretool(
        &PreToolInput {
            tool_name: "bash".to_string(),
            command: "git commit -m 'good'".to_string(),
            file_path: String::new(),
            cwd: wt.to_string_lossy().into_owned(),
            home_dir: Some(tmp.path().join("home")),
        },
        &cfg,
    );
    assert!(
        !ok_commit.is_deny(),
        "expected allow commit in worktree, got {:?}",
        ok_commit
    );

    // Allowed read/maintenance commands on main -> ALLOW
    for cmd in [
        "git status",
        "git diff",
        "git log -n 5",
        "git pull --ff-only",
    ] {
        let r = evaluate_pretool(
            &PreToolInput {
                tool_name: "bash".to_string(),
                command: cmd.to_string(),
                file_path: String::new(),
                cwd: repo.to_string_lossy().into_owned(),
                home_dir: Some(tmp.path().join("home")),
            },
            &cfg,
        );
        assert!(!r.is_deny());
    }

    // Protected path inside worktree -> DENY
    for path in [".env", ".env.local", "certs/server.pem", "keys/id.key"] {
        let r = evaluate_pretool(
            &PreToolInput {
                tool_name: "edit_file".to_string(),
                command: String::new(),
                file_path: wt.join(path).to_string_lossy().into_owned(),
                cwd: wt.to_string_lossy().into_owned(),
                home_dir: Some(tmp.path().join("home")),
            },
            &cfg,
        );
        assert!(r.is_deny(), "expected protected path deny for {path}");
        assert_eq!(r.rule, "protected_path");
    }

    // Mode::Lite allows main checkout edits
    let lite = RattleConfig {
        mode: Mode::Lite,
        ..Default::default()
    };
    let lite_res = evaluate_pretool(
        &PreToolInput {
            tool_name: "write_file".to_string(),
            command: String::new(),
            file_path: repo.join("notes.txt").to_string_lossy().into_owned(),
            cwd: repo.to_string_lossy().into_owned(),
            home_dir: Some(tmp.path().join("home")),
        },
        &lite,
    );
    assert!(!lite_res.is_deny());
}

#[test]
fn ensures_circuit_breaker_contract_and_promise_detection() {
    let tmp = TempDir::new("ensures");
    std::env::set_var("OPEN_RATTLE_STATE_DIR", tmp.path().join("state"));

    let mut cfg = RattleConfig::default();
    cfg.circuit_breaker.max_consecutive_blocks = 3;

    // Duplicate message hash escapes on 2nd repeat
    let inp_dup = StopGateInput {
        session_id: "sess-dup".to_string(),
        last_assistant_message: "I will monitor the deployment until it finishes.".to_string(),
        ..Default::default()
    };
    let r1 = evaluate_stop(&inp_dup, &cfg);
    assert!(r1.should_block);
    assert_eq!(r1.gate, "block_promise_without_action");

    let r2 = evaluate_stop(&inp_dup, &cfg);
    assert!(!r2.should_block);
    assert_eq!(r2.gate, "allow_duplicate_hash");

    // Consecutive cap escapes after 3 distinct blocks
    for i in 1..=3 {
        let r = evaluate_stop(
            &StopGateInput {
                session_id: "sess-cap".to_string(),
                last_assistant_message: format!("Attempt {i}: I will wait and verify later."),
                ..Default::default()
            },
            &cfg,
        );
        assert!(r.should_block, "attempt {i} should block");
    }
    let escaped = evaluate_stop(
        &StopGateInput {
            session_id: "sess-cap".to_string(),
            last_assistant_message: "Attempt 4: I will wait and verify later.".to_string(),
            ..Default::default()
        },
        &cfg,
    );
    assert!(!escaped.should_block);
    assert_eq!(escaped.gate, "allow_circuit_breaker");

    // New user turn resets counter
    let reset = evaluate_stop(
        &StopGateInput {
            session_id: "sess-cap".to_string(),
            execution_num: Some(0),
            continuation_active: false,
            last_user_input: "New task".to_string(),
            last_assistant_message: "I will monitor this new task.".to_string(),
            ..Default::default()
        },
        &cfg,
    );
    assert!(reset.should_block || reset.gate == "allow_circuit_breaker");

    // Exceptions: question, blocked, non-normal termination, background task
    for (label, inp) in [
        (
            "question",
            StopGateInput {
                session_id: "exc-1".to_string(),
                last_assistant_message: "I will verify after you choose: proceed?".to_string(),
                ..Default::default()
            },
        ),
        (
            "blocked",
            StopGateInput {
                session_id: "exc-2".to_string(),
                last_assistant_message: "Blocked by gate:owner until credentials arrive."
                    .to_string(),
                ..Default::default()
            },
        ),
        (
            "term",
            StopGateInput {
                session_id: "exc-3".to_string(),
                termination_reason: "USER_CANCELED".to_string(),
                last_assistant_message: "I will monitor.".to_string(),
                ..Default::default()
            },
        ),
        (
            "bg",
            StopGateInput {
                session_id: "exc-4".to_string(),
                fully_idle: false,
                background_tasks_count: 1,
                last_assistant_message: "I will wait for the task.".to_string(),
                ..Default::default()
            },
        ),
    ] {
        let r = evaluate_stop(&inp, &cfg);
        assert!(
            !r.should_block,
            "exception {label} should allow, got {:?}",
            r
        );
    }

    // Code-fence quoted promise does not trigger false positive
    let fenced = evaluate_stop(
        &StopGateInput {
            session_id: "fenced".to_string(),
            last_assistant_message: "Updated docs with example:\n```\nI will wait and monitor\n```"
                .to_string(),
            ..Default::default()
        },
        &cfg,
    );
    assert!(!fenced.should_block);

    // Contract status=done STILL executes ensures
    let proj = tmp.path().join("proj");
    fs::create_dir_all(proj.join(".rattle")).unwrap();
    fs::write(
        proj.join(".rattle/contract.json"),
        json!({
            "issue": "DEMO-1",
            "status": "done",
            "ensures": [{"name": "must-fail", "cmd": "exit 3", "expect_exit": 0}]
        })
        .to_string(),
    )
    .unwrap();
    let done_fail = evaluate_stop(
        &StopGateInput {
            session_id: "contract-done".to_string(),
            cwd: Some(proj.to_string_lossy().into_owned()),
            last_assistant_message: "All complete.".to_string(),
            ..Default::default()
        },
        &cfg,
    );
    assert!(done_fail.should_block);
    assert_eq!(done_fail.gate, "block_rattle_ensures");

    // Contract status=blocked exempts ensures
    fs::write(
        proj.join(".rattle/contract.json"),
        json!({
            "issue": "DEMO-1",
            "status": "blocked",
            "ensures": [{"name": "must-fail", "cmd": "exit 3", "expect_exit": 0}]
        })
        .to_string(),
    )
    .unwrap();
    let blocked_ok = evaluate_stop(
        &StopGateInput {
            session_id: "contract-blocked".to_string(),
            cwd: Some(proj.to_string_lossy().into_owned()),
            last_assistant_message: "Waiting on upstream.".to_string(),
            ..Default::default()
        },
        &cfg,
    );
    assert!(!blocked_ok.should_block);
    assert_eq!(blocked_ok.gate, "allow_contract_blocked");

    // Ensure rule stdout_eq + timeout check
    let cfg_timeout = RattleConfig {
        ensures: vec![EnsureRule {
            name: "exact-out".to_string(),
            cmd: "echo hello".to_string(),
            cwd: None,
            expect_exit: 0,
            expect_stdout_contains: Some("ell".to_string()),
            expect_stdout_eq: Some("hello".to_string()),
            timeout_secs: 5,
        }],
        ..Default::default()
    };
    let ok_ensure = evaluate_stop(
        &StopGateInput {
            session_id: "stdout-ok".to_string(),
            last_assistant_message: "Done.".to_string(),
            ..Default::default()
        },
        &cfg_timeout,
    );
    assert!(!ok_ensure.should_block);
}

#[test]
fn all_nine_agents_install_preserve_siblings_doctor_uninstall() {
    let tmp = TempDir::new("installers");
    let proj = tmp.path().join("proj");
    let home = tmp.path().join("home");
    fs::create_dir_all(&proj).unwrap();
    fs::create_dir_all(&home).unwrap();

    // Seed existing Claude settings with a sibling handler in the SAME matcher group + unrelated key
    let claude_path = target_path_for(AgentKind::Claude, Scope::Project, &proj, &home);
    fs::create_dir_all(claude_path.parent().unwrap()).unwrap();
    fs::write(
        &claude_path,
        serde_json::to_string_pretty(&json!({
            "theme": "dark",
            "hooks": {
                "PreToolUse": [
                    {
                        "matcher": "Bash|Write|Edit|MultiEdit",
                        "hooks": [
                            {"type": "command", "command": "echo existing-guard", "timeout": 5}
                        ]
                    }
                ],
                "Stop": [
                    {
                        "hooks": [
                            {"type": "command", "command": "echo existing-stop", "timeout": 5}
                        ]
                    }
                ]
            }
        }))
        .unwrap(),
    )
    .unwrap();

    // Seed existing Cursor hooks with sibling handler
    let cursor_path = target_path_for(AgentKind::Cursor, Scope::Project, &proj, &home);
    fs::create_dir_all(cursor_path.parent().unwrap()).unwrap();
    fs::write(
        &cursor_path,
        serde_json::to_string_pretty(&json!({
            "version": 1,
            "hooks": {
                "beforeShellExecution": [{"command": "echo user-cursor-hook", "timeout": 5}]
            }
        }))
        .unwrap(),
    )
    .unwrap();

    for &agent in &AgentKind::ALL {
        install_agent(
            agent,
            Scope::Project,
            &proj,
            &home,
            "/usr/local/bin/open-rattle",
        )
        .unwrap();
        // Idempotent re-install
        install_agent(
            agent,
            Scope::Project,
            &proj,
            &home,
            "/usr/local/bin/open-rattle",
        )
        .unwrap();
        assert!(
            is_installed(agent, Scope::Project, &proj, &home),
            "expected {agent} installed"
        );
    }

    // Verify sibling handlers & unrelated keys preserved
    let claude_json: Value =
        serde_json::from_str(&fs::read_to_string(&claude_path).unwrap()).unwrap();
    assert_eq!(claude_json["theme"], "dark");
    let pre_hooks = claude_json["hooks"]["PreToolUse"][0]["hooks"]
        .as_array()
        .unwrap();
    assert_eq!(
        pre_hooks.len(),
        2,
        "must contain sibling + single open-rattle entry"
    );
    assert_eq!(pre_hooks[0]["command"], "echo existing-guard");

    let doc = build_doctor_report(&proj, &home);
    assert!(doc.agents.iter().all(|a| a.project_installed));

    for &agent in &AgentKind::ALL {
        uninstall_agent(agent, Scope::Project, &proj, &home).unwrap();
        assert!(
            !is_installed(agent, Scope::Project, &proj, &home),
            "expected {agent} uninstalled"
        );
    }

    // Verify sibling handlers STILL intact after uninstall
    let claude_after: Value =
        serde_json::from_str(&fs::read_to_string(&claude_path).unwrap()).unwrap();
    assert_eq!(claude_after["theme"], "dark");
    let pre_after = claude_after["hooks"]["PreToolUse"][0]["hooks"]
        .as_array()
        .unwrap();
    assert_eq!(pre_after.len(), 1);
    assert_eq!(pre_after[0]["command"], "echo existing-guard");
    let stop_after = claude_after["hooks"]["Stop"][0]["hooks"]
        .as_array()
        .unwrap();
    assert_eq!(stop_after.len(), 1);
    assert_eq!(stop_after[0]["command"], "echo existing-stop");

    let cursor_after: Value =
        serde_json::from_str(&fs::read_to_string(&cursor_path).unwrap()).unwrap();
    assert_eq!(cursor_after["version"], 1);
    assert_eq!(
        cursor_after["hooks"]["beforeShellExecution"][0]["command"],
        "echo user-cursor-hook"
    );
}

#[test]
fn all_nine_agents_hook_protocol_roundtrip_and_fail_open() {
    let tmp = TempDir::new("hook-proto");
    std::env::set_var("OPEN_RATTLE_STATE_DIR", tmp.path().join("state"));

    // Fail-open on malformed / empty stdin
    for &agent in &AgentKind::ALL {
        for bad in ["", "not-json", "[1,2,3]"] {
            let r = handle_hook(agent, HookEvent::PreTool, bad, true);
            assert_eq!(r.exit_code, 0);
            assert_eq!(r.stdout, "{}");
        }
    }

    let deny_cmd = "rm -rf /";

    // Claude deny
    let claude = handle_hook(
        AgentKind::Claude,
        HookEvent::PreTool,
        &json!({"tool_name":"Bash","tool_input":{"command":deny_cmd},"cwd":tmp.path()}).to_string(),
        false,
    );
    assert_eq!(claude.exit_code, 0);
    let v: Value = serde_json::from_str(&claude.stdout).unwrap();
    assert_eq!(v["hookSpecificOutput"]["permissionDecision"], "deny");

    // AGY deny + stop continue
    let agy = handle_hook(
        AgentKind::Agy,
        HookEvent::PreTool,
        &json!({"toolCall":{"name":"run_command","args":{"CommandLine":deny_cmd}},"cwd":tmp.path()}).to_string(),
        false,
    );
    assert_eq!(agy.exit_code, 0);
    assert_eq!(
        serde_json::from_str::<Value>(&agy.stdout).unwrap()["decision"],
        "deny"
    );

    let agy_stop = handle_hook(
        AgentKind::Agy,
        HookEvent::Stop,
        &json!({
            "conversationId": "agy-s1",
            "fullyIdle": true,
            "last_assistant_message": "I will wait and verify later."
        })
        .to_string(),
        false,
    );
    assert_eq!(agy_stop.exit_code, 0);
    assert_eq!(
        serde_json::from_str::<Value>(&agy_stop.stdout).unwrap()["decision"],
        "continue"
    );

    // Codex deny -> stderr + exit 2
    let codex = handle_hook(
        AgentKind::Codex,
        HookEvent::PreTool,
        &json!({"tool_name":"Bash","tool_input":{"command":deny_cmd},"cwd":tmp.path()}).to_string(),
        false,
    );
    assert_eq!(codex.exit_code, 2);
    assert!(codex.stderr.contains("open-rattle"));

    // Cursor deny + stop followup_message
    let cursor = handle_hook(
        AgentKind::Cursor,
        HookEvent::PreTool,
        &json!({"command":deny_cmd,"cwd":tmp.path()}).to_string(),
        false,
    );
    assert_eq!(cursor.exit_code, 0);
    assert_eq!(
        serde_json::from_str::<Value>(&cursor.stdout).unwrap()["permission"],
        "deny"
    );

    let cursor_stop = handle_hook(
        AgentKind::Cursor,
        HookEvent::Stop,
        &json!({
            "conversation_id": "cur-s1",
            "last_assistant_message": "I will monitor this until green."
        })
        .to_string(),
        false,
    );
    assert_eq!(cursor_stop.exit_code, 0);
    assert!(
        serde_json::from_str::<Value>(&cursor_stop.stdout).unwrap()["followup_message"].is_string()
    );

    // Gemini deny + AfterAgent deny
    let gemini = handle_hook(
        AgentKind::Gemini,
        HookEvent::PreTool,
        &json!({"tool_name":"run_shell_command","tool_input":{"command":deny_cmd},"cwd":tmp.path()}).to_string(),
        false,
    );
    assert_eq!(gemini.exit_code, 0);
    assert_eq!(
        serde_json::from_str::<Value>(&gemini.stdout).unwrap()["decision"],
        "deny"
    );

    let gemini_stop = handle_hook(
        AgentKind::Gemini,
        HookEvent::Stop,
        &json!({
            "session_id": "gem-s1",
            "prompt_response": "I will verify the result later."
        })
        .to_string(),
        false,
    );
    assert_eq!(gemini_stop.exit_code, 0);
    assert_eq!(
        serde_json::from_str::<Value>(&gemini_stop.stdout).unwrap()["decision"],
        "deny"
    );

    // OpenCode / OmO / GJC / Universal with --exit-on-deny
    for agent in [
        AgentKind::Opencode,
        AgentKind::Omo,
        AgentKind::Gjc,
        AgentKind::Universal,
    ] {
        let r = handle_hook(
            agent,
            HookEvent::PreTool,
            &json!({"tool_name":"bash","tool_input":{"command":deny_cmd},"cwd":tmp.path()})
                .to_string(),
            true,
        );
        assert_eq!(
            r.exit_code, 2,
            "agent {agent} should exit 2 with --exit-on-deny"
        );
        assert_eq!(
            serde_json::from_str::<Value>(&r.stdout).unwrap()["decision"],
            "deny"
        );
    }
}

#[test]
fn cli_init_mode_check_stats_and_wrap_e2e() {
    let tmp = TempDir::new("cli");
    let proj = tmp.path().join("proj");
    let state = tmp.path().join("state");
    fs::create_dir_all(&proj).unwrap();
    fs::create_dir_all(&state).unwrap();

    fs::write(proj.join("Cargo.toml"), "[package]\nname=\"demo\"\n").unwrap();

    let (code, out, _) = run_cli(&proj, &state, &["init", "--mode", "standard"], None);
    assert_eq!(code, 0);
    assert!(out.contains("Rust"));
    assert!(proj.join("rattle.toml").is_file());

    // Replace ensures with fast deterministic check
    fs::write(
        proj.join("rattle.toml"),
        "mode = \"standard\"\n\n[[ensures]]\nname = \"echo-check\"\ncmd = \"echo ok\"\nexpect_exit = 0\nexpect_stdout_eq = \"ok\"\ntimeout_secs = 5\n",
    )
    .unwrap();

    let (code, out, _) = run_cli(&proj, &state, &["check", "--json"], None);
    assert_eq!(code, 0);
    let check_json: Value = serde_json::from_str(&out).unwrap();
    assert_eq!(check_json["passed"], true);

    let (code, out, _) = run_cli(&proj, &state, &["mode"], None);
    assert_eq!(code, 0);
    assert_eq!(out.trim(), "standard");

    let (code, _, _) = run_cli(&proj, &state, &["mode", "strict"], None);
    assert_eq!(code, 0);
    let (code, out, _) = run_cli(&proj, &state, &["mode"], None);
    assert_eq!(code, 0);
    assert_eq!(out.trim(), "strict");

    // Hook writes receipt to both global and project ledgers; stats must deduplicate by id
    let payload =
        json!({"tool_name":"Bash","tool_input":{"command":"rm -rf /"},"cwd":proj}).to_string();
    let (code, _, _) = run_cli(
        &proj,
        &state,
        &["hook", "claude", "pre-tool"],
        Some(&payload),
    );
    assert_eq!(code, 0);

    let ok_payload =
        json!({"tool_name":"Bash","tool_input":{"command":"git status"},"cwd":proj}).to_string();
    let (code, _, _) = run_cli(
        &proj,
        &state,
        &["hook", "claude", "pre-tool"],
        Some(&ok_payload),
    );
    assert_eq!(code, 0);

    // Wrap pass & fail
    let (code, _, _) = run_cli(&proj, &state, &["wrap", "--", "sh", "-c", "echo hi"], None);
    assert_eq!(code, 0);

    let (code, _, stderr) = run_cli(&proj, &state, &["wrap", "--", "rm", "-rf", "/"], None);
    assert_eq!(code, 2);
    assert!(stderr.contains("open-rattle"));

    let (code, out, _) = run_cli(&proj, &state, &["stats", "--json"], None);
    assert_eq!(code, 0);
    let stats: Value = serde_json::from_str(&out).unwrap();
    // 2 hook calls + 2 wrap calls = 4 (no double counting across global + project ledgers!)
    assert_eq!(stats["total"], 4);
    assert_eq!(stats["denied"], 2);
    assert_eq!(stats["allowed"], 2);
}
