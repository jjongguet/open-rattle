use crate::cli::{AgentKind, HookEvent};
use crate::config::load_config;
use crate::ensures::{evaluate_stop, StopGateInput};
use crate::receipts::record_receipt;
use crate::requires::{evaluate_pretool, PreToolInput};
use serde_json::{json, Value};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::time::Instant;

const TAIL_CHUNK_BYTES: u64 = 262_144;

#[derive(Debug, Clone)]
pub struct HookResponse {
    pub stdout: String,
    pub stderr: String,
    pub exit_code: i32,
}

impl HookResponse {
    fn json_ok(val: Value) -> Self {
        Self {
            stdout: val.to_string(),
            stderr: String::new(),
            exit_code: 0,
        }
    }

    fn fail_open() -> Self {
        Self::json_ok(json!({}))
    }
}

fn read_tail_lines(path_str: &str) -> Vec<String> {
    let path = Path::new(path_str.trim());
    if !path.is_file() {
        return Vec::new();
    }
    let Ok(meta) = fs::metadata(path) else {
        return Vec::new();
    };
    let size = meta.len();
    if size == 0 {
        return Vec::new();
    }
    if size <= TAIL_CHUNK_BYTES {
        return fs::read_to_string(path)
            .map(|s| s.lines().map(str::to_string).collect())
            .unwrap_or_default();
    }
    let Ok(mut file) = File::open(path) else {
        return Vec::new();
    };
    let seek_pos = size - TAIL_CHUNK_BYTES;
    if file.seek(SeekFrom::Start(seek_pos)).is_err() {
        return Vec::new();
    }
    let mut buf = Vec::new();
    if file.read_to_end(&mut buf).is_err() {
        return Vec::new();
    }
    String::from_utf8_lossy(&buf)
        .lines()
        .skip(1) // Drop potentially truncated first line
        .map(str::to_string)
        .collect()
}

fn extract_content_text(content: &Value) -> String {
    match content {
        Value::String(s) => s.clone(),
        Value::Array(items) => {
            let mut parts = Vec::new();
            for item in items {
                match item {
                    Value::String(s) => parts.push(s.clone()),
                    Value::Object(map) => {
                        let is_text = map
                            .get("type")
                            .and_then(|v| v.as_str())
                            .map(|t| matches!(t, "text" | "output_text"))
                            .unwrap_or(true);
                        if is_text {
                            if let Some(t) = map
                                .get("text")
                                .or_else(|| map.get("content"))
                                .and_then(|v| v.as_str())
                            {
                                parts.push(t.to_string());
                            }
                        }
                    }
                    _ => {}
                }
            }
            parts.join("\n")
        }
        _ => String::new(),
    }
}

fn extract_last_agy_message(transcript_path: Option<&str>) -> String {
    let Some(tp) = transcript_path else {
        return String::new();
    };
    for line in read_tail_lines(tp).into_iter().rev() {
        let trimmed = line.trim();
        if trimmed.is_empty() || !trimmed.contains("PLANNER_RESPONSE") {
            continue;
        }
        let Ok(obj) = serde_json::from_str::<Value>(trimmed) else {
            continue;
        };
        if obj.get("type").and_then(|v| v.as_str()) == Some("PLANNER_RESPONSE") {
            return obj
                .get("content")
                .map(extract_content_text)
                .unwrap_or_default();
        }
    }
    String::new()
}

fn extract_last_claude_message(transcript_path: Option<&str>) -> String {
    let Some(tp) = transcript_path else {
        return String::new();
    };
    for line in read_tail_lines(tp).into_iter().rev() {
        let trimmed = line.trim();
        if trimmed.is_empty() || !trimmed.contains("assistant") {
            continue;
        }
        let Ok(obj) = serde_json::from_str::<Value>(trimmed) else {
            continue;
        };
        let msg = obj.get("message").filter(|v| v.is_object());
        let role = msg
            .and_then(|m| m.get("role"))
            .or_else(|| obj.get("role"))
            .or_else(|| obj.get("type"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if role.eq_ignore_ascii_case("assistant") {
            let content = msg
                .and_then(|m| m.get("content"))
                .or_else(|| obj.get("content"));
            return content.map(extract_content_text).unwrap_or_default();
        }
    }
    String::new()
}

fn extract_last_codex_message(transcript_path: Option<&str>) -> String {
    let Some(tp) = transcript_path else {
        return String::new();
    };
    for line in read_tail_lines(tp).into_iter().rev() {
        let trimmed = line.trim();
        if trimmed.is_empty()
            || (!trimmed.contains("assistant") && !trimmed.contains("agent_message"))
        {
            continue;
        }
        let Ok(obj) = serde_json::from_str::<Value>(trimmed) else {
            continue;
        };
        let candidate = obj.get("payload").filter(|v| v.is_object()).unwrap_or(&obj);
        let msg_type = candidate
            .get("type")
            .or_else(|| obj.get("type"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if msg_type.eq_ignore_ascii_case("agent_message") {
            let text = candidate
                .get("message")
                .or_else(|| candidate.get("text"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            if !text.trim().is_empty() {
                return text.to_string();
            }
            continue;
        }
        let role = candidate
            .get("role")
            .or_else(|| obj.get("role"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if role.eq_ignore_ascii_case("assistant") {
            let text = candidate
                .get("content")
                .map(extract_content_text)
                .unwrap_or_default();
            if !text.trim().is_empty() {
                return text;
            }
        }
    }
    String::new()
}

fn first_str<'a>(map: &'a Value, keys: &[&str]) -> &'a str {
    for k in keys {
        if let Some(s) = map.get(*k).and_then(|v| v.as_str()) {
            return s;
        }
    }
    ""
}

fn count_background_tasks(val: Option<&Value>) -> usize {
    match val {
        Some(Value::Array(arr)) => arr.len(),
        Some(Value::Object(map)) => map.len(),
        Some(Value::Number(n)) => n.as_u64().unwrap_or(0) as usize,
        _ => 0,
    }
}

fn parse_pretool_input(agent: AgentKind, payload: &Value) -> PreToolInput {
    let cwd = first_str(payload, &["cwd", "workingDirectory"]).to_string();

    if agent == AgentKind::Agy {
        let tool_call = payload.get("toolCall").unwrap_or(&Value::Null);
        let tool_name = first_str(tool_call, &["name"]).to_string();
        let args = tool_call.get("args").unwrap_or(&Value::Null);
        let command = first_str(args, &["CommandLine", "command"]).to_string();
        let file_path = first_str(args, &["Path", "TargetFile", "file_path", "path"]).to_string();
        return PreToolInput {
            tool_name,
            command,
            file_path,
            cwd,
            home_dir: None,
        };
    }

    if agent == AgentKind::Cursor {
        if let Some(cmd) = payload.get("command").and_then(|v| v.as_str()) {
            return PreToolInput {
                tool_name: "bash".to_string(),
                command: cmd.to_string(),
                file_path: String::new(),
                cwd,
                home_dir: None,
            };
        }
    }

    let tool_name = first_str(payload, &["tool_name", "toolName", "tool"]).to_string();
    let input = payload
        .get("tool_input")
        .or_else(|| payload.get("toolInput"))
        .or_else(|| payload.get("args"))
        .or_else(|| payload.get("input"))
        .unwrap_or(&Value::Null);
    let command = first_str(input, &["command", "cmd", "CommandLine"]).to_string();
    let file_path = first_str(
        input,
        &[
            "file_path",
            "filePath",
            "path",
            "Path",
            "target_file",
            "TargetFile",
        ],
    )
    .to_string();

    PreToolInput {
        tool_name,
        command,
        file_path,
        cwd,
        home_dir: None,
    }
}

fn parse_stop_input(agent: AgentKind, payload: &Value) -> StopGateInput {
    let cwd_str = first_str(payload, &["cwd", "workingDirectory"]);
    let cwd = if cwd_str.is_empty() {
        None
    } else {
        Some(cwd_str.to_string())
    };
    let artifact_str = first_str(
        payload,
        &[
            "artifactDirectoryPath",
            "artifact_directory_path",
            "artifact_dir",
        ],
    );
    let artifact_dir = if artifact_str.is_empty() {
        None
    } else {
        Some(artifact_str.to_string())
    };

    match agent {
        AgentKind::Agy => {
            let session_id = {
                let s = first_str(payload, &["conversationId", "session_id"]);
                if s.is_empty() { "default" } else { s }.to_string()
            };
            let transcript_path = payload.get("transcriptPath").and_then(|v| v.as_str());
            let execution_num = payload
                .get("executionNum")
                .and_then(|v| v.as_i64())
                .or(Some(0));
            let termination_reason = {
                let s = first_str(payload, &["terminationReason"]);
                if s.is_empty() { "NO_TOOL_CALL" } else { s }.to_string()
            };
            // Protojson omits false bool fields, so omitted `fullyIdle` defaults to false.
            let fully_idle = payload
                .get("fullyIdle")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let continuation_active = payload
                .get("continuationActive")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let last_user_input = first_str(payload, &["lastUserInput"]).to_string();
            let direct_msg =
                first_str(payload, &["last_assistant_message", "lastAssistantMessage"]);
            let last_assistant_message = if !direct_msg.trim().is_empty() {
                direct_msg.to_string()
            } else {
                extract_last_agy_message(transcript_path)
            };
            StopGateInput {
                session_id,
                artifact_dir,
                execution_num,
                termination_reason,
                fully_idle,
                continuation_active,
                background_tasks_count: if fully_idle { 0 } else { 1 },
                last_assistant_message,
                last_user_input,
                cwd,
            }
        }
        AgentKind::Claude | AgentKind::Codex => {
            let session_id = {
                let s = first_str(payload, &["session_id", "thread_id", "conversation_id"]);
                if s.is_empty() { "default" } else { s }.to_string()
            };
            let transcript_path = payload
                .get("transcript_path")
                .or_else(|| payload.get("rollout_path"))
                .and_then(|v| v.as_str());
            let stop_hook_active = payload
                .get("stop_hook_active")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let bg_count = count_background_tasks(payload.get("background_tasks"));
            let direct_msg = first_str(
                payload,
                &[
                    "last_assistant_message",
                    "assistant_message",
                    "last-assistant-message",
                ],
            );
            let last_assistant_message = if !direct_msg.trim().is_empty() {
                direct_msg.to_string()
            } else if agent == AgentKind::Claude {
                extract_last_claude_message(transcript_path)
            } else {
                extract_last_codex_message(transcript_path)
            };
            StopGateInput {
                session_id,
                artifact_dir,
                execution_num: None,
                termination_reason: "NO_TOOL_CALL".to_string(),
                fully_idle: bg_count == 0,
                continuation_active: stop_hook_active,
                background_tasks_count: bg_count,
                last_assistant_message,
                last_user_input: String::new(),
                cwd,
            }
        }
        AgentKind::Gemini => {
            let session_id = {
                let s = first_str(payload, &["session_id", "conversation_id"]);
                if s.is_empty() { "default" } else { s }.to_string()
            };
            let msg =
                first_str(payload, &["prompt_response", "last_assistant_message"]).to_string();
            let bg_count = count_background_tasks(payload.get("background_tasks"));
            StopGateInput {
                session_id,
                artifact_dir,
                execution_num: None,
                termination_reason: "NO_TOOL_CALL".to_string(),
                fully_idle: bg_count == 0,
                continuation_active: payload
                    .get("stop_hook_active")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false),
                background_tasks_count: bg_count,
                last_assistant_message: msg,
                last_user_input: String::new(),
                cwd,
            }
        }
        AgentKind::Cursor
        | AgentKind::Opencode
        | AgentKind::Omo
        | AgentKind::Gjc
        | AgentKind::Universal => {
            let session_id = {
                let s = first_str(payload, &["conversation_id", "session_id", "sessionID"]);
                if s.is_empty() { "default" } else { s }.to_string()
            };
            let msg = first_str(
                payload,
                &[
                    "last_assistant_message",
                    "prompt_response",
                    "assistant_message",
                    "message",
                ],
            )
            .to_string();
            let bg_count = count_background_tasks(payload.get("background_tasks"));
            StopGateInput {
                session_id,
                artifact_dir,
                execution_num: payload.get("execution_num").and_then(|v| v.as_i64()),
                termination_reason: {
                    let s = first_str(payload, &["termination_reason", "status"]);
                    if s.is_empty() || s.eq_ignore_ascii_case("completed") {
                        "NO_TOOL_CALL"
                    } else {
                        s
                    }
                    .to_string()
                },
                fully_idle: payload
                    .get("fully_idle")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(bg_count == 0),
                continuation_active: payload
                    .get("stop_hook_active")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false),
                background_tasks_count: bg_count,
                last_assistant_message: msg,
                last_user_input: first_str(payload, &["last_user_input"]).to_string(),
                cwd,
            }
        }
    }
}

pub fn handle_hook(
    agent: AgentKind,
    event: HookEvent,
    raw_stdin: &str,
    exit_on_deny: bool,
) -> HookResponse {
    let start = Instant::now();
    if raw_stdin.trim().is_empty() {
        return HookResponse::fail_open();
    }
    let Ok(payload) = serde_json::from_str::<Value>(raw_stdin) else {
        return HookResponse::fail_open();
    };
    if !payload.is_object() {
        return HookResponse::fail_open();
    }

    let fallback_cwd = std::env::current_dir().unwrap_or_else(|_| Path::new(".").to_path_buf());

    match event {
        HookEvent::PreTool => {
            let inp = parse_pretool_input(agent, &payload);
            let cfg_dir = if inp.cwd.trim().is_empty() {
                fallback_cwd
            } else {
                Path::new(&inp.cwd).to_path_buf()
            };
            let loaded = load_config(&cfg_dir);
            let result = evaluate_pretool(&inp, &loaded.config);
            let latency_ms = start.elapsed().as_secs_f64() * 1000.0;
            let decision_str = if result.is_deny() { "deny" } else { "allow" };
            record_receipt(
                agent.as_str(),
                event.as_str(),
                decision_str,
                &result.rule,
                latency_ms,
                &cfg_dir,
                loaded.config.mode,
            );

            if !result.is_deny() {
                return match agent {
                    AgentKind::Cursor => HookResponse::json_ok(json!({"permission": "allow"})),
                    AgentKind::Gemini
                    | AgentKind::Opencode
                    | AgentKind::Omo
                    | AgentKind::Gjc
                    | AgentKind::Universal => HookResponse::json_ok(json!({"decision": "allow"})),
                    AgentKind::Claude | AgentKind::Agy | AgentKind::Codex => {
                        HookResponse::json_ok(json!({}))
                    }
                };
            }

            match agent {
                AgentKind::Claude => HookResponse::json_ok(json!({
                    "hookSpecificOutput": {
                        "hookEventName": "PreToolUse",
                        "permissionDecision": "deny",
                        "permissionDecisionReason": result.reason
                    }
                })),
                AgentKind::Agy => HookResponse::json_ok(json!({
                    "decision": "deny",
                    "reason": result.reason
                })),
                AgentKind::Codex => HookResponse {
                    stdout: String::new(),
                    stderr: format!("{}\n", result.reason),
                    exit_code: 2,
                },
                AgentKind::Cursor => HookResponse::json_ok(json!({
                    "permission": "deny",
                    "user_message": result.reason,
                    "agent_message": result.reason
                })),
                AgentKind::Gemini => HookResponse::json_ok(json!({
                    "decision": "deny",
                    "reason": result.reason,
                    "systemMessage": result.reason
                })),
                AgentKind::Opencode | AgentKind::Omo | AgentKind::Gjc | AgentKind::Universal => {
                    HookResponse {
                        stdout: json!({
                            "decision": "deny",
                            "rule": result.rule,
                            "reason": result.reason
                        })
                        .to_string(),
                        stderr: String::new(),
                        exit_code: if exit_on_deny { 2 } else { 0 },
                    }
                }
            }
        }
        HookEvent::Stop => {
            let inp = parse_stop_input(agent, &payload);
            let cfg_dir = inp
                .cwd
                .as_deref()
                .filter(|s| !s.trim().is_empty())
                .map(Path::new)
                .map(Path::to_path_buf)
                .unwrap_or(fallback_cwd);
            let loaded = load_config(&cfg_dir);
            let result = evaluate_stop(&inp, &loaded.config);
            let latency_ms = start.elapsed().as_secs_f64() * 1000.0;
            let decision_str = if result.should_block {
                "block"
            } else {
                "allow"
            };
            record_receipt(
                agent.as_str(),
                event.as_str(),
                decision_str,
                &result.gate,
                latency_ms,
                &cfg_dir,
                loaded.config.mode,
            );

            if !result.should_block {
                return match agent {
                    AgentKind::Gemini
                    | AgentKind::Opencode
                    | AgentKind::Omo
                    | AgentKind::Gjc
                    | AgentKind::Universal => HookResponse::json_ok(json!({"decision": "allow"})),
                    AgentKind::Claude | AgentKind::Codex | AgentKind::Agy | AgentKind::Cursor => {
                        HookResponse::json_ok(json!({}))
                    }
                };
            }

            match agent {
                AgentKind::Claude | AgentKind::Codex => HookResponse::json_ok(json!({
                    "decision": "block",
                    "reason": result.reason
                })),
                AgentKind::Agy => HookResponse::json_ok(json!({
                    "decision": "continue",
                    "reason": result.reason
                })),
                AgentKind::Cursor => HookResponse::json_ok(json!({
                    "followup_message": result.reason
                })),
                AgentKind::Gemini => HookResponse::json_ok(json!({
                    "decision": "deny",
                    "reason": result.reason,
                    "systemMessage": result.reason
                })),
                AgentKind::Opencode | AgentKind::Omo | AgentKind::Gjc | AgentKind::Universal => {
                    HookResponse {
                        stdout: json!({
                            "decision": "block",
                            "gate": result.gate,
                            "reason": result.reason
                        })
                        .to_string(),
                        stderr: String::new(),
                        exit_code: if exit_on_deny { 2 } else { 0 },
                    }
                }
            }
        }
    }
}
