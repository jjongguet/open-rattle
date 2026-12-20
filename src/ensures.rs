use crate::cli::Mode;
use crate::config::{atomic_write_file, find_git_root, EnsureRule, RattleConfig};
use regex::Regex;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::OnceLock;
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone)]
pub struct StopGateInput {
    pub session_id: String,
    pub artifact_dir: Option<String>,
    pub execution_num: Option<i64>,
    pub termination_reason: String,
    pub fully_idle: bool,
    pub continuation_active: bool,
    pub background_tasks_count: usize,
    pub last_assistant_message: String,
    pub last_user_input: String,
    pub cwd: Option<String>,
}

impl Default for StopGateInput {
    fn default() -> Self {
        Self {
            session_id: "default".to_string(),
            artifact_dir: None,
            execution_num: Some(0),
            termination_reason: "NO_TOOL_CALL".to_string(),
            fully_idle: true,
            continuation_active: false,
            background_tasks_count: 0,
            last_assistant_message: String::new(),
            last_user_input: String::new(),
            cwd: None,
        }
    }
}

#[derive(Debug, Clone)]
pub struct StopGateResult {
    pub should_block: bool,
    pub gate: String,
    pub reason: String,
}

impl StopGateResult {
    pub fn allow(gate: &str) -> Self {
        Self {
            should_block: false,
            gate: gate.to_string(),
            reason: String::new(),
        }
    }

    pub fn block(gate: &str, reason: impl Into<String>) -> Self {
        Self {
            should_block: true,
            gate: gate.to_string(),
            reason: reason.into(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct EnsureOutcome {
    pub name: String,
    pub cmd: String,
    pub passed: bool,
    pub exit_code: Option<i32>,
    pub expected_exit: i32,
    pub duration_ms: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct StopState {
    #[serde(default)]
    session_id: String,
    #[serde(default)]
    consecutive_blocks: usize,
    #[serde(default)]
    last_msg_hash: String,
    #[serde(default)]
    last_execution_num: Option<i64>,
    #[serde(default)]
    last_continuation_active: bool,
    #[serde(default)]
    last_user_input: String,
    #[serde(default)]
    updated_at: u64,
}

const TRAILING_WRAPPERS: &[char] = &[
    ' ', '\t', '\r', '\n', '"', '\'', '`', '*', '_', ')', ']', '>', '】',
];

fn promise_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r"(?is)(?:will\s+(?:wait|monitor|verify|watch)|will\s+keep\s+(?:monitoring|watching|waiting)|i'?ll\s+(?:wait|monitor|check\s+back)|기다리겠|모니터링하겠|감시하겠|지켜보겠|검증하겠|확인\s*후\s*보고|검증\s*(?:후|·)\s*보고|(?:완료되면|완료\s*시).{0,20}(?:보고|진행|검증))",
        )
        .expect("valid promise regex")
    })
}

fn blocked_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)(?:\bgate:owner\b|\bgate:external\b|\bblocked\b)")
            .expect("valid blocked regex")
    })
}

fn owner_input_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r"(?i)(?:please\s+(?:confirm|provide|approve|choose|let\s+me\s+know)|awaiting\s+your\s+(?:input|approval|confirmation|response)|알려\s*주세요|선택해\s*주세요|확인해\s*주세요|승인해\s*주세요|입력해\s*주세요|결정해\s*주세요|답변해\s*주세요|진행할까요|진행해도\s*될까요|어떻게\s*할까요|원하시나요)",
        )
        .expect("valid owner input regex")
    })
}

fn completion_claim_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r"(?i)(?:\ball\s+(?:done|complete|completed|finished)\b|\b(?:i|we)\s+(?:have|'ve)\s+(?:completed|finished|implemented|fixed|merged)\b|\b(?:task|work|implementation|changes?)\s+(?:is|are)\s+(?:complete|completed|done|finished)\b|완료했(?:습니다|어요|다)|완료되었(?:습니다|어요)|마쳤(?:습니다|어요)|마무리했(?:습니다|어요)|끝냈(?:습니다|어요)|반영했(?:습니다|어요)|적용했(?:습니다|어요)|처리했(?:습니다|어요)|(?:구현|작업|수정|머지|검증)\s*완료)",
        )
        .expect("valid completion claim regex")
    })
}

fn strip_quoted_examples(text: &str) -> String {
    static FENCED: OnceLock<Regex> = OnceLock::new();
    static INLINE: OnceLock<Regex> = OnceLock::new();
    static QUOTED: OnceLock<Regex> = OnceLock::new();

    let fenced = FENCED.get_or_init(|| Regex::new(r"(?s)```.*?```").unwrap());
    let inline = INLINE.get_or_init(|| Regex::new(r"`[^`\n]+`").unwrap());
    let quoted = QUOTED.get_or_init(|| Regex::new(r#""[^"\n]{2,240}""#).unwrap());

    let s = fenced.replace_all(text, " ");
    let s = inline.replace_all(&s, " ");
    quoted.replace_all(&s, " ").into_owned()
}

fn is_question_ending(text: &str) -> bool {
    let Some(last) = text.lines().map(str::trim).rfind(|l| !l.is_empty()) else {
        return false;
    };
    let tail = last.trim_end_matches(TRAILING_WRAPPERS);
    tail.ends_with('?') || tail.ends_with('？')
}

fn has_question_exception(text: &str) -> bool {
    is_question_ending(text) || owner_input_re().is_match(text)
}

fn sanitize_session_id(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-') {
                c
            } else {
                '_'
            }
        })
        .take(128)
        .collect();
    if cleaned.is_empty() {
        "default".to_string()
    } else {
        cleaned
    }
}

pub fn state_base_dir() -> PathBuf {
    if let Ok(custom) = std::env::var("OPEN_RATTLE_STATE_DIR") {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    if let Ok(xdg) = std::env::var("XDG_STATE_HOME") {
        let trimmed = xdg.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed).join("open-rattle");
        }
    }
    if let Some(home) = dirs::home_dir() {
        return home.join(".local").join("state").join("open-rattle");
    }
    std::env::temp_dir().join("open-rattle")
}

fn state_path_for(session_id: &str) -> PathBuf {
    state_base_dir()
        .join("stop-state")
        .join(format!("{}.json", sanitize_session_id(session_id)))
}

fn load_state(path: &Path) -> StopState {
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_state(path: &Path, state: &StopState) {
    if let Ok(json) = serde_json::to_string(state) {
        let _ = atomic_write_file(path, &json);
    }
}

fn compute_msg_hash(text: &str) -> String {
    let normalized: String = text.split_whitespace().collect::<Vec<&str>>().join(" ");
    if normalized.is_empty() {
        return String::new();
    }
    let mut hasher = Sha256::new();
    hasher.update(normalized.as_bytes());
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(16);
    for byte in &digest[..8] {
        hex.push_str(&format!("{byte:02x}"));
    }
    hex
}

fn unix_timestamp() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn load_contract(cwd: Option<&Path>, artifact_dir: Option<&str>) -> Option<serde_json::Value> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(dir) = cwd {
        candidates.push(dir.join(".rattle").join("contract.json"));
        if let Some((repo_root, _)) = find_git_root(dir) {
            if repo_root != dir {
                candidates.push(repo_root.join(".rattle").join("contract.json"));
            }
        }
    }
    if let Some(ad) = artifact_dir {
        if !ad.trim().is_empty() {
            candidates.push(
                PathBuf::from(ad.trim())
                    .join("scratch")
                    .join("completion_contract.json"),
            );
        }
    }
    for path in candidates {
        if path.is_file() {
            if let Ok(raw) = fs::read_to_string(&path) {
                if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                    if val.is_object() {
                        return Some(val);
                    }
                }
            }
        }
    }
    None
}

pub fn extract_contract_ensures(contract: &serde_json::Value) -> Vec<EnsureRule> {
    let Some(arr) = contract.get("ensures").and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    let mut rules = Vec::new();
    for (idx, item) in arr.iter().enumerate() {
        if let Some(cmd) = item.as_str() {
            rules.push(EnsureRule {
                name: format!("contract[{idx}]"),
                cmd: cmd.to_string(),
                cwd: None,
                expect_exit: 0,
                expect_stdout_contains: None,
                expect_stdout_eq: None,
                timeout_secs: 10,
            });
            continue;
        }
        let Some(obj) = item.as_object() else {
            continue;
        };
        let cmd = obj
            .get("cmd")
            .or_else(|| obj.get("command"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if cmd.is_empty() {
            continue;
        }
        let name = obj
            .get("name")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| format!("contract[{idx}]"));
        let cwd = obj.get("cwd").and_then(|v| v.as_str()).map(str::to_string);
        let expect_exit = obj
            .get("expect_exit")
            .and_then(|v| v.as_i64())
            .map(|v| v as i32)
            .unwrap_or(0);
        let expect_stdout_contains = obj
            .get("expect_stdout_contains")
            .and_then(|v| v.as_str())
            .map(str::to_string);
        let expect_stdout_eq = obj
            .get("expect_stdout_eq")
            .and_then(|v| v.as_str())
            .map(str::to_string);
        let timeout_secs = obj
            .get("timeout_secs")
            .or_else(|| obj.get("timeout"))
            .or_else(|| obj.get("timeout_seconds"))
            .and_then(|v| v.as_u64())
            .filter(|&v| v > 0)
            .unwrap_or(10);

        rules.push(EnsureRule {
            name,
            cmd,
            cwd,
            expect_exit,
            expect_stdout_contains,
            expect_stdout_eq,
            timeout_secs,
        });
    }
    rules
}

pub fn shell_command(cmd: &str) -> Command {
    #[cfg(unix)]
    {
        let mut c = Command::new("/bin/sh");
        c.arg("-c").arg(cmd);
        c
    }
    #[cfg(windows)]
    {
        let mut c = Command::new("cmd");
        c.arg("/C").arg(cmd);
        c
    }
}

fn run_single_ensure(
    rule: &EnsureRule,
    default_cwd: Option<&Path>,
    effective_timeout: Duration,
) -> EnsureOutcome {
    let start = Instant::now();
    let mut cmd = shell_command(&rule.cmd);
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());

    if let Some(ref raw_cwd) = rule.cwd {
        let cand = PathBuf::from(raw_cwd);
        let resolved = if cand.is_absolute() {
            cand
        } else if let Some(base) = default_cwd {
            base.join(cand)
        } else {
            cand
        };
        if resolved.is_dir() {
            cmd.current_dir(resolved);
        }
    } else if let Some(base) = default_cwd {
        if base.is_dir() {
            cmd.current_dir(base);
        }
    }

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            return EnsureOutcome {
                name: rule.name.clone(),
                cmd: rule.cmd.clone(),
                passed: false,
                exit_code: None,
                expected_exit: rule.expect_exit,
                duration_ms: start.elapsed().as_millis() as u64,
                error: Some(format!("exec error: {e}")),
            };
        }
    };

    let stdout_handle = child.stdout.take().map(|mut s| {
        thread::spawn(move || {
            let mut buf = Vec::new();
            let _ = s.read_to_end(&mut buf);
            String::from_utf8_lossy(&buf).into_owned()
        })
    });
    let stderr_handle = child.stderr.take().map(|mut s| {
        thread::spawn(move || {
            let mut buf = Vec::new();
            let _ = s.read_to_end(&mut buf);
            String::from_utf8_lossy(&buf).into_owned()
        })
    });

    let mut timed_out = false;
    let status = loop {
        match child.try_wait() {
            Ok(Some(st)) => break Some(st),
            Ok(None) => {
                if start.elapsed() >= effective_timeout {
                    timed_out = true;
                    let _ = child.kill();
                    break child.wait().ok();
                }
                thread::sleep(Duration::from_millis(10));
            }
            Err(_) => break None,
        }
    };

    let stdout = stdout_handle
        .and_then(|h| h.join().ok())
        .unwrap_or_default();
    let _stderr = stderr_handle
        .and_then(|h| h.join().ok())
        .unwrap_or_default();
    let duration_ms = start.elapsed().as_millis() as u64;

    if timed_out {
        return EnsureOutcome {
            name: rule.name.clone(),
            cmd: rule.cmd.clone(),
            passed: false,
            exit_code: None,
            expected_exit: rule.expect_exit,
            duration_ms,
            error: Some(format!(
                "timeout after {:.1}s",
                effective_timeout.as_secs_f64()
            )),
        };
    }

    let exit_code = status.and_then(|s| s.code());
    if exit_code != Some(rule.expect_exit) {
        return EnsureOutcome {
            name: rule.name.clone(),
            cmd: rule.cmd.clone(),
            passed: false,
            exit_code,
            expected_exit: rule.expect_exit,
            duration_ms,
            error: Some(format!(
                "exit={:?} (expected {})",
                exit_code, rule.expect_exit
            )),
        };
    }

    if let Some(ref needle) = rule.expect_stdout_contains {
        if !stdout.contains(needle.as_str()) {
            return EnsureOutcome {
                name: rule.name.clone(),
                cmd: rule.cmd.clone(),
                passed: false,
                exit_code,
                expected_exit: rule.expect_exit,
                duration_ms,
                error: Some(format!("stdout missing {needle:?}")),
            };
        }
    }

    if let Some(ref expected) = rule.expect_stdout_eq {
        let actual = stdout.trim_end_matches(['\r', '\n']);
        let exp = expected.trim_end_matches(['\r', '\n']);
        if actual != exp {
            return EnsureOutcome {
                name: rule.name.clone(),
                cmd: rule.cmd.clone(),
                passed: false,
                exit_code,
                expected_exit: rule.expect_exit,
                duration_ms,
                error: Some(format!("stdout={actual:?} (expected {exp:?})")),
            };
        }
    }

    EnsureOutcome {
        name: rule.name.clone(),
        cmd: rule.cmd.clone(),
        passed: true,
        exit_code,
        expected_exit: rule.expect_exit,
        duration_ms,
        error: None,
    }
}

pub fn run_ensures_rules(
    rules: &[EnsureRule],
    default_cwd: Option<&Path>,
    total_budget_secs: u64,
) -> Vec<EnsureOutcome> {
    let budget = Duration::from_secs(total_budget_secs.max(1));
    let start = Instant::now();
    let mut outcomes = Vec::with_capacity(rules.len());

    for rule in rules {
        let elapsed = start.elapsed();
        if elapsed >= budget {
            outcomes.push(EnsureOutcome {
                name: rule.name.clone(),
                cmd: rule.cmd.clone(),
                passed: false,
                exit_code: None,
                expected_exit: rule.expect_exit,
                duration_ms: 0,
                error: Some(format!(
                    "total ensures budget ({total_budget_secs}s) exceeded"
                )),
            });
            break;
        }
        let remaining = budget - elapsed;
        let item_limit = Duration::from_secs(rule.timeout_secs.max(1));
        outcomes.push(run_single_ensure(
            rule,
            default_cwd,
            item_limit.min(remaining),
        ));
    }

    outcomes
}

pub fn combine_ensures(
    config: &RattleConfig,
    contract: Option<&serde_json::Value>,
) -> Vec<EnsureRule> {
    let mut rules = config.ensures.clone();
    if let Some(c) = contract {
        rules.extend(extract_contract_ensures(c));
    }
    rules
}

fn check_dirty_worktree(cwd: &Path, text: &str, mode: Mode) -> Option<String> {
    let is_strict = mode == Mode::Strict;
    if !is_strict {
        let stripped = strip_quoted_examples(text);
        if !completion_claim_re().is_match(&stripped) {
            return None;
        }
    }
    if !cwd.is_dir() {
        return None;
    }
    let has_wt_segment = cwd.components().any(|c| c.as_os_str() == ".worktrees");
    let git_found = find_git_root(cwd);
    let is_linked_wt = git_found
        .as_ref()
        .map(|(_, entry)| entry.is_file())
        .unwrap_or(false);
    if !has_wt_segment && !is_linked_wt {
        return None;
    }

    let output = Command::new("git")
        .arg("-C")
        .arg(cwd)
        .args(["status", "--porcelain"])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    let dirty: Vec<&str> = stdout
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect();
    if dirty.is_empty() {
        return None;
    }
    let preview = dirty
        .iter()
        .take(3)
        .copied()
        .collect::<Vec<&str>>()
        .join(", ");
    Some(format!(
        "[open-rattle] Dirty worktree detected ({}): {} uncommitted item(s) remain ({preview}). Commit/clean changes or state Blocked status before stopping.",
        cwd.display(),
        dirty.len()
    ))
}

pub fn evaluate_stop(inp: &StopGateInput, config: &RattleConfig) -> StopGateResult {
    if std::env::var("OPEN_RATTLE_BYPASS").ok().as_deref() == Some("1") {
        return StopGateResult::allow("bypass");
    }
    if config.mode == Mode::Off {
        return StopGateResult::allow("mode_off");
    }

    let session_id = sanitize_session_id(&inp.session_id);
    let state_path = state_path_for(&session_id);
    let mut prev = load_state(&state_path);
    if prev.session_id != session_id {
        prev = StopState::default();
    }

    let mut consecutive_blocks = prev.consecutive_blocks;
    let mut last_msg_hash = prev.last_msg_hash.clone();

    // Gate 0a: Reset counters on a new user turn.
    let is_new_turn = if let Some(exec_num) = inp.execution_num {
        if exec_num == 0 && !inp.continuation_active {
            let user_changed = !inp.last_user_input.is_empty()
                && !prev.last_user_input.is_empty()
                && inp.last_user_input != prev.last_user_input;
            let had_prior =
                prev.last_execution_num.unwrap_or(0) > 0 || prev.last_continuation_active;
            had_prior || user_changed
        } else {
            false
        }
    } else {
        !inp.continuation_active && prev.last_continuation_active
    };

    if is_new_turn {
        consecutive_blocks = 0;
        last_msg_hash.clear();
    }

    let persist = |blocks: usize, hash: &str| {
        let next = StopState {
            session_id: session_id.clone(),
            consecutive_blocks: blocks,
            last_msg_hash: hash.to_string(),
            last_execution_num: inp.execution_num,
            last_continuation_active: inp.continuation_active,
            last_user_input: inp.last_user_input.clone(),
            updated_at: unix_timestamp(),
        };
        save_state(&state_path, &next);
    };

    // Gate 0b: Non-normal termination exits safely.
    let term = if inp.termination_reason.trim().is_empty() {
        "NO_TOOL_CALL"
    } else {
        inp.termination_reason.trim()
    };
    if !term.eq_ignore_ascii_case("NO_TOOL_CALL") {
        persist(0, "");
        return StopGateResult::allow("allow_termination_reason");
    }

    // Gate 0c: Active background tasks are valid reactive wait.
    if !inp.fully_idle || inp.background_tasks_count > 0 {
        persist(0, "");
        return StopGateResult::allow("allow_background");
    }

    let text = inp.last_assistant_message.trim();

    // Gate 0d: Explicit question or request for user input exits safely.
    if !text.is_empty() && has_question_exception(text) {
        persist(0, "");
        return StopGateResult::allow("allow_question");
    }

    // Gate 0e: Explicit Blocked escalation exits safely.
    if !text.is_empty() && blocked_re().is_match(text) {
        persist(0, "");
        return StopGateResult::allow("allow_blocked_message");
    }

    let cwd_path = inp
        .cwd
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from);

    // Gate 1: Contract & ensures re-execution (Lite, Standard, Strict)
    let mut candidate: Option<(&'static str, String)> = None;
    let contract = load_contract(cwd_path.as_deref(), inp.artifact_dir.as_deref());
    if let Some(ref c) = contract {
        let status = c
            .get("status")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_ascii_lowercase();
        if status == "blocked" {
            persist(0, "");
            return StopGateResult::allow("allow_contract_blocked");
        }
        if status == "open" {
            let issue = c
                .get("issue")
                .and_then(|v| v.as_str())
                .unwrap_or("task")
                .trim();
            let unmet: Vec<String> = c
                .get("checks")
                .and_then(|v| v.as_object())
                .map(|map| {
                    map.iter()
                        .filter(|(_, val)| val.as_bool() != Some(true))
                        .map(|(k, _)| k.clone())
                        .collect()
                })
                .unwrap_or_default();
            let reason = if unmet.is_empty() {
                format!(
                    "[open-rattle] Completion contract ({issue}) is still status='open'. Update it to 'done' (or 'blocked') before stopping."
                )
            } else {
                format!(
                    "[open-rattle] Completion contract ({issue}) has unmet checks: [{}]. Verify them and update status='done' (or 'blocked').",
                    unmet.join(", ")
                )
            };
            candidate = Some(("block_contract_open", reason));
        }
    }

    if candidate.is_none() {
        let rules = combine_ensures(config, contract.as_ref());
        if !rules.is_empty() {
            let outcomes = run_ensures_rules(
                &rules,
                cwd_path.as_deref(),
                config.circuit_breaker.total_ensures_budget_secs,
            );
            let failures: Vec<String> = outcomes
                .into_iter()
                .filter(|o| !o.passed)
                .map(|o| {
                    format!(
                        "{}: {}",
                        o.name,
                        o.error.unwrap_or_else(|| "failed".to_string())
                    )
                })
                .collect();
            if !failures.is_empty() {
                candidate = Some((
                    "block_rattle_ensures",
                    format!(
                        "[open-rattle] Ensures verification failed: {}. Resolve failing checks before stopping.",
                        failures.join("; ")
                    ),
                ));
            }
        }
    }

    // Gate 2: Dirty worktree & Promise-without-Action (Standard & Strict only)
    if candidate.is_none() && matches!(config.mode, Mode::Standard | Mode::Strict) {
        if let Some(ref cwd) = cwd_path {
            if let Some(reason) = check_dirty_worktree(cwd, text, config.mode) {
                candidate = Some(("block_dirty_worktree", reason));
            }
        }
    }

    if candidate.is_none()
        && matches!(config.mode, Mode::Standard | Mode::Strict)
        && !text.is_empty()
    {
        let stripped = strip_quoted_examples(text);
        if promise_re().is_match(&stripped) {
            candidate = Some((
                "block_promise_without_action",
                "[open-rattle] Promise-without-Action detected: you promised to wait/monitor/verify without an active background task or tool call. Run the verification now or report Blocked status.".to_string(),
            ));
        }
    }

    let Some((gate, reason)) = candidate else {
        persist(0, "");
        return StopGateResult::allow("allow_clean");
    };

    // Circuit Breaker: cap consecutive blocks & duplicate message loops.
    let msg_hash = compute_msg_hash(text);
    if consecutive_blocks >= config.circuit_breaker.max_consecutive_blocks {
        persist(
            consecutive_blocks,
            if msg_hash.is_empty() {
                &last_msg_hash
            } else {
                &msg_hash
            },
        );
        return StopGateResult::allow("allow_circuit_breaker");
    }

    if !msg_hash.is_empty()
        && !last_msg_hash.is_empty()
        && msg_hash == last_msg_hash
        && consecutive_blocks >= 1
    {
        persist(consecutive_blocks, &msg_hash);
        return StopGateResult::allow("allow_duplicate_hash");
    }

    persist(consecutive_blocks + 1, &msg_hash);
    StopGateResult::block(gate, reason)
}
