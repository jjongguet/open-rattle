use crate::cli::{AgentKind, Scope};
use crate::config::{atomic_write_file, load_config};
use crate::receipts::{global_receipts_path, project_receipts_path};
use serde::Serialize;
use serde_json::{json, Map, Value};
use std::fs;
use std::path::{Path, PathBuf};

const OPENCODE_MARKER: &str = "// Managed by open-rattle";
const OMO_MARKER: &str = "// Managed by open-rattle (omo)";

#[derive(Debug, Clone, Serialize)]
pub struct InstallAction {
    pub agent: String,
    pub scope: String,
    pub path: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct AgentDoctorStatus {
    pub agent: String,
    pub project_installed: bool,
    pub project_path: String,
    pub global_installed: bool,
    pub global_path: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct DoctorReport {
    pub version: String,
    pub binary: String,
    pub config_source: Option<String>,
    pub mode: String,
    pub bypass_active: bool,
    pub worktree_only: bool,
    pub ensures_count: usize,
    pub forbid_count: usize,
    pub global_receipts: String,
    pub global_receipts_exists: bool,
    pub project_receipts: Option<String>,
    pub agents: Vec<AgentDoctorStatus>,
}

pub fn target_path_for(
    agent: AgentKind,
    scope: Scope,
    project_root: &Path,
    home_dir: &Path,
) -> PathBuf {
    match (agent, scope) {
        (AgentKind::Claude, Scope::Project) => project_root.join(".claude").join("settings.json"),
        (AgentKind::Claude, Scope::Global) => home_dir.join(".claude").join("settings.json"),
        (AgentKind::Codex, Scope::Project) => project_root.join(".codex").join("hooks.json"),
        (AgentKind::Codex, Scope::Global) => home_dir.join(".codex").join("hooks.json"),
        (AgentKind::Agy, Scope::Project) => project_root.join(".agents").join("hooks.json"),
        (AgentKind::Agy, Scope::Global) => {
            home_dir.join(".gemini").join("config").join("hooks.json")
        }
        (AgentKind::Opencode, Scope::Project) => project_root
            .join(".opencode")
            .join("plugins")
            .join("open-rattle.ts"),
        (AgentKind::Opencode, Scope::Global) => home_dir
            .join(".config")
            .join("opencode")
            .join("plugins")
            .join("open-rattle.ts"),
        (AgentKind::Omo, Scope::Project) => project_root
            .join(".opencode")
            .join("plugins")
            .join("open-rattle-omo.ts"),
        (AgentKind::Omo, Scope::Global) => home_dir
            .join(".config")
            .join("opencode")
            .join("plugins")
            .join("open-rattle-omo.ts"),
        (AgentKind::Cursor, Scope::Project) => project_root.join(".cursor").join("hooks.json"),
        (AgentKind::Cursor, Scope::Global) => home_dir.join(".cursor").join("hooks.json"),
        (AgentKind::Gemini, Scope::Project) => project_root.join(".gemini").join("settings.json"),
        (AgentKind::Gemini, Scope::Global) => home_dir.join(".gemini").join("settings.json"),
        (AgentKind::Gjc, Scope::Project) => project_root.join(".gjc").join("hooks.json"),
        (AgentKind::Gjc, Scope::Global) => home_dir.join(".gjc").join("hooks.json"),
        (AgentKind::Universal, Scope::Project) => project_root.join(".rattle").join("hooks.json"),
        (AgentKind::Universal, Scope::Global) => home_dir
            .join(".config")
            .join("open-rattle")
            .join("hooks.json"),
    }
}

pub fn resolve_agents(
    spec: &str,
    project_root: &Path,
    home_dir: &Path,
) -> Result<Vec<AgentKind>, String> {
    let trimmed = spec.trim().to_ascii_lowercase();
    if trimmed == "all" {
        return Ok(AgentKind::ALL.to_vec());
    }
    if trimmed == "auto" {
        let mut detected = Vec::new();
        let has_dir = |p: PathBuf| p.exists();
        if has_dir(project_root.join(".claude")) || has_dir(home_dir.join(".claude")) {
            detected.push(AgentKind::Claude);
        }
        if has_dir(project_root.join(".codex")) || has_dir(home_dir.join(".codex")) {
            detected.push(AgentKind::Codex);
        }
        if has_dir(project_root.join(".agents")) || has_dir(home_dir.join(".gemini").join("config"))
        {
            detected.push(AgentKind::Agy);
        }
        if has_dir(project_root.join(".opencode"))
            || has_dir(home_dir.join(".config").join("opencode"))
        {
            detected.push(AgentKind::Opencode);
        }
        if has_dir(project_root.join(".opencode").join("oh-my-opencode.json"))
            || has_dir(project_root.join(".opencode").join("oh-my-opencode.jsonc"))
            || has_dir(
                home_dir
                    .join(".config")
                    .join("opencode")
                    .join("oh-my-opencode.json"),
            )
            || has_dir(
                home_dir
                    .join(".config")
                    .join("opencode")
                    .join("oh-my-opencode.jsonc"),
            )
        {
            detected.push(AgentKind::Omo);
        }
        if has_dir(project_root.join(".cursor")) || has_dir(home_dir.join(".cursor")) {
            detected.push(AgentKind::Cursor);
        }
        if has_dir(project_root.join(".gemini")) || has_dir(home_dir.join(".gemini")) {
            detected.push(AgentKind::Gemini);
        }
        if has_dir(project_root.join(".gjc")) || has_dir(home_dir.join(".gjc")) {
            detected.push(AgentKind::Gjc);
        }
        if detected.is_empty() {
            detected.push(AgentKind::Universal);
        }
        return Ok(detected);
    }

    let mut out = Vec::new();
    for part in trimmed.split(',') {
        let name = part.trim();
        if name.is_empty() {
            continue;
        }
        let agent = AgentKind::parse_name(name)
            .ok_or_else(|| format!("unknown agent `{name}` (supported: claude, codex, agy, opencode, omo, cursor, gemini, gjc, universal, auto, all)"))?;
        if !out.contains(&agent) {
            out.push(agent);
        }
    }
    if out.is_empty() {
        return Err("no agents specified".to_string());
    }
    Ok(out)
}

fn quote_bin(binary: &str) -> String {
    if binary.contains(' ') {
        format!("\"{}\"", binary.replace('"', "\\\""))
    } else {
        binary.to_string()
    }
}

fn hook_command(binary: &str, agent: AgentKind, event: &str, exit_on_deny: bool) -> String {
    let suffix = if exit_on_deny { " --exit-on-deny" } else { "" };
    format!(
        "{} hook {} {event}{suffix}",
        quote_bin(binary),
        agent.as_str()
    )
}

fn is_open_rattle_command(cmd: &str, agent: AgentKind) -> bool {
    let needle = format!("hook {} ", agent.as_str());
    cmd.contains(&needle)
        && (cmd.contains("open-rattle")
            || cmd.trim_end().ends_with("pre-tool")
            || cmd.trim_end().ends_with("stop")
            || cmd.contains("--exit-on-deny"))
}

fn is_open_rattle_handler(val: &Value, agent: AgentKind) -> bool {
    val.get("command")
        .and_then(|v| v.as_str())
        .map(|cmd| is_open_rattle_command(cmd, agent))
        .unwrap_or(false)
}

fn load_json_object(path: &Path) -> Result<Map<String, Value>, String> {
    if !path.is_file() {
        return Ok(Map::new());
    }
    let raw =
        fs::read_to_string(path).map_err(|e| format!("failed to read {}: {e}", path.display()))?;
    if raw.trim().is_empty() {
        return Ok(Map::new());
    }
    let val: Value = serde_json::from_str(&raw)
        .map_err(|e| format!("invalid JSON in {}: {e}", path.display()))?;
    match val {
        Value::Object(map) => Ok(map),
        _ => Err(format!("expected JSON object in {}", path.display())),
    }
}

fn save_json_object(path: &Path, map: &Map<String, Value>) -> Result<(), String> {
    let rendered = serde_json::to_string_pretty(&Value::Object(map.clone()))
        .map_err(|e| format!("failed to serialize JSON: {e}"))?;
    atomic_write_file(path, &format!("{rendered}\n"))
}

fn ensure_object_mut<'a>(map: &'a mut Map<String, Value>, key: &str) -> &'a mut Map<String, Value> {
    if !map.get(key).map(|v| v.is_object()).unwrap_or(false) {
        map.insert(key.to_string(), Value::Object(Map::new()));
    }
    map.get_mut(key).and_then(Value::as_object_mut).unwrap()
}

fn ensure_array_mut<'a>(map: &'a mut Map<String, Value>, key: &str) -> &'a mut Vec<Value> {
    if !map.get(key).map(|v| v.is_array()).unwrap_or(false) {
        map.insert(key.to_string(), Value::Array(Vec::new()));
    }
    map.get_mut(key).and_then(Value::as_array_mut).unwrap()
}

/// Upsert a open-rattle handler into a grouped event array (`[{"matcher"?, "hooks": [...]}]`),
/// preserving all unrelated groups and sibling handlers inside the same group.
fn upsert_grouped_handler(
    groups: &mut Vec<Value>,
    matcher: Option<&str>,
    handler: Value,
    agent: AgentKind,
) {
    for group in groups.iter_mut() {
        let Some(gobj) = group.as_object_mut() else {
            continue;
        };
        let group_matcher = gobj.get("matcher").and_then(|v| v.as_str());
        let matcher_eq = match (matcher, group_matcher) {
            (Some(want), Some(have)) => want == have,
            (None, None) | (None, Some("")) => true,
            _ => false,
        };
        if matcher_eq {
            let hooks = ensure_array_mut(gobj, "hooks");
            if let Some(pos) = hooks.iter().position(|h| is_open_rattle_handler(h, agent)) {
                hooks[pos] = handler;
            } else {
                hooks.push(handler);
            }
            return;
        }
    }

    let mut new_group = Map::new();
    if let Some(m) = matcher {
        new_group.insert("matcher".to_string(), Value::String(m.to_string()));
    }
    new_group.insert("hooks".to_string(), Value::Array(vec![handler]));
    groups.push(Value::Object(new_group));
}

/// Remove ONLY open-rattle handlers from a grouped event array. Keep any group
/// that still contains sibling handlers; drop groups only when empty.
fn remove_grouped_handler(groups: &mut Vec<Value>, agent: AgentKind) -> bool {
    let mut changed = false;
    groups.retain_mut(|group| {
        let Some(gobj) = group.as_object_mut() else {
            return true;
        };
        let Some(hooks) = gobj.get_mut("hooks").and_then(Value::as_array_mut) else {
            return true;
        };
        let before = hooks.len();
        hooks.retain(|h| !is_open_rattle_handler(h, agent));
        if hooks.len() != before {
            changed = true;
        }
        !hooks.is_empty()
    });
    changed
}

fn upsert_flat_handler(handlers: &mut Vec<Value>, handler: Value, agent: AgentKind) {
    if let Some(pos) = handlers
        .iter()
        .position(|h| is_open_rattle_handler(h, agent))
    {
        handlers[pos] = handler;
    } else {
        handlers.push(handler);
    }
}

fn remove_flat_handler(handlers: &mut Vec<Value>, agent: AgentKind) -> bool {
    let before = handlers.len();
    handlers.retain(|h| !is_open_rattle_handler(h, agent));
    handlers.len() != before
}

fn render_opencode_plugin(binary: &str, agent: AgentKind) -> String {
    let marker = if agent == AgentKind::Omo {
        OMO_MARKER
    } else {
        OPENCODE_MARKER
    };
    let agent_name = agent.as_str();
    let export_name = if agent == AgentKind::Omo {
        "OpenRattleOmoPlugin"
    } else {
        "OpenRattlePlugin"
    };
    let bin_escaped = binary.replace('\\', "\\\\").replace('"', "\\\"");
    format!(
        "{marker}\n\
         import {{ spawnSync }} from \"node:child_process\";\n\
         \n\
         const BIN = \"{bin_escaped}\";\n\
         \n\
         function runHook(event: \"pre-tool\" | \"stop\", payload: unknown): {{ status: number | null; stdout: string }} {{\n\
           const res = spawnSync(BIN, [\"hook\", \"{agent_name}\", event, \"--exit-on-deny\"], {{\n\
             input: JSON.stringify(payload),\n\
             encoding: \"utf8\",\n\
             timeout: 25000,\n\
           }});\n\
           return {{ status: res.status, stdout: (res.stdout ?? \"\").trim() }};\n\
         }}\n\
         \n\
         export const {export_name} = async ({{ directory }}: {{ directory?: string }}) => {{\n\
           return {{\n\
             \"tool.execute.before\": async (input: {{ tool?: string; sessionID?: string }}, output: {{ args?: Record<string, unknown> }}) => {{\n\
               const res = runHook(\"pre-tool\", {{\n\
                 tool_name: input?.tool ?? \"\",\n\
                 tool_input: output?.args ?? {{}},\n\
                 cwd: directory ?? process.cwd(),\n\
               }});\n\
               if (res.status === 2) {{\n\
                 let reason = \"[open-rattle] blocked by policy\";\n\
                 try {{\n\
                   const parsed = JSON.parse(res.stdout);\n\
                   if (typeof parsed?.reason === \"string\" && parsed.reason) reason = parsed.reason;\n\
                 }} catch {{}}\n\
                 throw new Error(reason);\n\
               }}\n\
             }},\n\
             \"session.idle\": async (event: {{ sessionID?: string }}) => {{\n\
               runHook(\"stop\", {{\n\
                 session_id: event?.sessionID ?? \"default\",\n\
                 cwd: directory ?? process.cwd(),\n\
                 fully_idle: true,\n\
               }});\n\
             }},\n\
           }};\n\
         }};\n\
         \n\
         export default {export_name};\n"
    )
}

pub fn install_agent(
    agent: AgentKind,
    scope: Scope,
    project_root: &Path,
    home_dir: &Path,
    binary: &str,
) -> Result<InstallAction, String> {
    let path = target_path_for(agent, scope, project_root, home_dir);

    match agent {
        AgentKind::Claude | AgentKind::Codex | AgentKind::Gjc => {
            let mut root = load_json_object(&path)?;
            let hooks = ensure_object_mut(&mut root, "hooks");
            let exit_on_deny = agent == AgentKind::Gjc;
            let pre_handler = json!({
                "type": "command",
                "command": hook_command(binary, agent, "pre-tool", exit_on_deny),
                "timeout": 8
            });
            let stop_handler = json!({
                "type": "command",
                "command": hook_command(binary, agent, "stop", exit_on_deny),
                "timeout": 25
            });
            let pre_groups = ensure_array_mut(hooks, "PreToolUse");
            upsert_grouped_handler(
                pre_groups,
                Some("Bash|Write|Edit|MultiEdit"),
                pre_handler,
                agent,
            );
            let stop_groups = ensure_array_mut(hooks, "Stop");
            upsert_grouped_handler(stop_groups, None, stop_handler, agent);
            save_json_object(&path, &root)?;
        }
        AgentKind::Gemini => {
            let mut root = load_json_object(&path)?;
            let hooks = ensure_object_mut(&mut root, "hooks");
            let pre_handler = json!({
                "name": "open-rattle-requires",
                "type": "command",
                "command": hook_command(binary, agent, "pre-tool", false),
                "timeout": 8
            });
            let stop_handler = json!({
                "name": "open-rattle-ensures",
                "type": "command",
                "command": hook_command(binary, agent, "stop", false),
                "timeout": 25
            });
            let before_groups = ensure_array_mut(hooks, "BeforeTool");
            upsert_grouped_handler(
                before_groups,
                Some("run_shell_command|write_file|replace"),
                pre_handler,
                agent,
            );
            let after_groups = ensure_array_mut(hooks, "AfterAgent");
            upsert_grouped_handler(after_groups, None, stop_handler, agent);
            save_json_object(&path, &root)?;
        }
        AgentKind::Agy => {
            let mut root = load_json_object(&path)?;
            let entry = ensure_object_mut(&mut root, "open-rattle");
            let pre_handler = json!({
                "type": "command",
                "command": hook_command(binary, agent, "pre-tool", false),
                "timeout": 8
            });
            let stop_handler = json!({
                "type": "command",
                "command": hook_command(binary, agent, "stop", false),
                "timeout": 25
            });
            let pre_groups = ensure_array_mut(entry, "PreToolUse");
            upsert_grouped_handler(
                pre_groups,
                Some("run_command|write_file|edit_file"),
                pre_handler,
                agent,
            );
            let stop_handlers = ensure_array_mut(entry, "Stop");
            upsert_flat_handler(stop_handlers, stop_handler, agent);
            save_json_object(&path, &root)?;
        }
        AgentKind::Cursor => {
            let mut root = load_json_object(&path)?;
            root.entry("version".to_string())
                .or_insert_with(|| json!(1));
            let hooks = ensure_object_mut(&mut root, "hooks");
            let pre_handler = json!({
                "command": hook_command(binary, agent, "pre-tool", false),
                "timeout": 8
            });
            let stop_handler = json!({
                "command": hook_command(binary, agent, "stop", false),
                "timeout": 25
            });
            let pre_list = ensure_array_mut(hooks, "beforeShellExecution");
            upsert_flat_handler(pre_list, pre_handler, agent);
            let stop_list = ensure_array_mut(hooks, "stop");
            upsert_flat_handler(stop_list, stop_handler, agent);
            save_json_object(&path, &root)?;
        }
        AgentKind::Opencode | AgentKind::Omo => {
            let content = render_opencode_plugin(binary, agent);
            atomic_write_file(&path, &content)?;
        }
        AgentKind::Universal => {
            let mut root = load_json_object(&path)?;
            root.entry("schema".to_string())
                .or_insert_with(|| json!("open-rattle.universal.v1"));
            let hooks = ensure_object_mut(&mut root, "hooks");
            let pre_handler = json!({
                "command": hook_command(binary, agent, "pre-tool", true),
                "timeout": 8
            });
            let stop_handler = json!({
                "command": hook_command(binary, agent, "stop", true),
                "timeout": 25
            });
            let pre_list = ensure_array_mut(hooks, "pre-tool");
            upsert_flat_handler(pre_list, pre_handler, agent);
            let stop_list = ensure_array_mut(hooks, "stop");
            upsert_flat_handler(stop_list, stop_handler, agent);
            save_json_object(&path, &root)?;
        }
    }

    Ok(InstallAction {
        agent: agent.as_str().to_string(),
        scope: scope.as_str().to_string(),
        path: path.to_string_lossy().into_owned(),
        status: "installed".to_string(),
    })
}

pub fn uninstall_agent(
    agent: AgentKind,
    scope: Scope,
    project_root: &Path,
    home_dir: &Path,
) -> Result<InstallAction, String> {
    let path = target_path_for(agent, scope, project_root, home_dir);
    if !path.is_file() {
        return Ok(InstallAction {
            agent: agent.as_str().to_string(),
            scope: scope.as_str().to_string(),
            path: path.to_string_lossy().into_owned(),
            status: "not_installed".to_string(),
        });
    }

    let removed = match agent {
        AgentKind::Opencode | AgentKind::Omo => {
            let marker = if agent == AgentKind::Omo {
                OMO_MARKER
            } else {
                OPENCODE_MARKER
            };
            let content = fs::read_to_string(&path).unwrap_or_default();
            if content.contains(marker) {
                fs::remove_file(&path)
                    .map_err(|e| format!("failed to remove {}: {e}", path.display()))?;
                true
            } else {
                false
            }
        }
        AgentKind::Claude | AgentKind::Codex | AgentKind::Gjc => {
            let mut root = load_json_object(&path)?;
            let mut changed = false;
            if let Some(hooks) = root.get_mut("hooks").and_then(Value::as_object_mut) {
                for key in ["PreToolUse", "Stop"] {
                    if let Some(arr) = hooks.get_mut(key).and_then(Value::as_array_mut) {
                        if remove_grouped_handler(arr, agent) {
                            changed = true;
                        }
                        if arr.is_empty() {
                            hooks.remove(key);
                        }
                    }
                }
            }
            if changed {
                save_json_object(&path, &root)?;
            }
            changed
        }
        AgentKind::Gemini => {
            let mut root = load_json_object(&path)?;
            let mut changed = false;
            if let Some(hooks) = root.get_mut("hooks").and_then(Value::as_object_mut) {
                for key in ["BeforeTool", "AfterAgent"] {
                    if let Some(arr) = hooks.get_mut(key).and_then(Value::as_array_mut) {
                        if remove_grouped_handler(arr, agent) {
                            changed = true;
                        }
                        if arr.is_empty() {
                            hooks.remove(key);
                        }
                    }
                }
            }
            if changed {
                save_json_object(&path, &root)?;
            }
            changed
        }
        AgentKind::Agy => {
            let mut root = load_json_object(&path)?;
            let mut changed = false;
            let mut drop_key = false;
            if let Some(entry) = root.get_mut("open-rattle").and_then(Value::as_object_mut) {
                if let Some(arr) = entry.get_mut("PreToolUse").and_then(Value::as_array_mut) {
                    if remove_grouped_handler(arr, agent) {
                        changed = true;
                    }
                    if arr.is_empty() {
                        entry.remove("PreToolUse");
                    }
                }
                if let Some(arr) = entry.get_mut("Stop").and_then(Value::as_array_mut) {
                    if remove_flat_handler(arr, agent) {
                        changed = true;
                    }
                    if arr.is_empty() {
                        entry.remove("Stop");
                    }
                }
                if entry.is_empty() {
                    drop_key = true;
                }
            }
            if drop_key {
                root.remove("open-rattle");
                changed = true;
            }
            if changed {
                save_json_object(&path, &root)?;
            }
            changed
        }
        AgentKind::Cursor => {
            let mut root = load_json_object(&path)?;
            let mut changed = false;
            if let Some(hooks) = root.get_mut("hooks").and_then(Value::as_object_mut) {
                for key in ["beforeShellExecution", "stop"] {
                    if let Some(arr) = hooks.get_mut(key).and_then(Value::as_array_mut) {
                        if remove_flat_handler(arr, agent) {
                            changed = true;
                        }
                        if arr.is_empty() {
                            hooks.remove(key);
                        }
                    }
                }
            }
            if changed {
                save_json_object(&path, &root)?;
            }
            changed
        }
        AgentKind::Universal => {
            let mut root = load_json_object(&path)?;
            let mut changed = false;
            if let Some(hooks) = root.get_mut("hooks").and_then(Value::as_object_mut) {
                for key in ["pre-tool", "stop"] {
                    if let Some(arr) = hooks.get_mut(key).and_then(Value::as_array_mut) {
                        if remove_flat_handler(arr, agent) {
                            changed = true;
                        }
                        if arr.is_empty() {
                            hooks.remove(key);
                        }
                    }
                }
            }
            if changed {
                save_json_object(&path, &root)?;
            }
            changed
        }
    };

    Ok(InstallAction {
        agent: agent.as_str().to_string(),
        scope: scope.as_str().to_string(),
        path: path.to_string_lossy().into_owned(),
        status: if removed { "removed" } else { "not_installed" }.to_string(),
    })
}

pub fn is_installed(agent: AgentKind, scope: Scope, project_root: &Path, home_dir: &Path) -> bool {
    let path = target_path_for(agent, scope, project_root, home_dir);
    if !path.is_file() {
        return false;
    }
    let Ok(raw) = fs::read_to_string(&path) else {
        return false;
    };
    match agent {
        AgentKind::Opencode => raw.contains(OPENCODE_MARKER),
        AgentKind::Omo => raw.contains(OMO_MARKER),
        _ => raw.contains(&format!("hook {} ", agent.as_str())),
    }
}

pub fn build_doctor_report(project_root: &Path, home_dir: &Path) -> DoctorReport {
    let binary = std::env::current_exe()
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_else(|_| "open-rattle".to_string());
    let loaded = load_config(project_root);
    let global_receipts = global_receipts_path();
    let project_receipts =
        project_receipts_path(project_root).map(|p| p.to_string_lossy().into_owned());
    let bypass_active = std::env::var("OPEN_RATTLE_BYPASS").ok().as_deref() == Some("1");

    let agents = AgentKind::ALL
        .iter()
        .map(|&agent| AgentDoctorStatus {
            agent: agent.as_str().to_string(),
            project_installed: is_installed(agent, Scope::Project, project_root, home_dir),
            project_path: target_path_for(agent, Scope::Project, project_root, home_dir)
                .to_string_lossy()
                .into_owned(),
            global_installed: is_installed(agent, Scope::Global, project_root, home_dir),
            global_path: target_path_for(agent, Scope::Global, project_root, home_dir)
                .to_string_lossy()
                .into_owned(),
        })
        .collect();

    DoctorReport {
        version: env!("CARGO_PKG_VERSION").to_string(),
        binary,
        config_source: loaded.source_path.map(|p| p.to_string_lossy().into_owned()),
        mode: loaded.config.mode.as_str().to_string(),
        bypass_active,
        worktree_only: loaded.config.requires.worktree_only,
        ensures_count: loaded.config.ensures.len(),
        forbid_count: loaded.config.requires.forbid.len(),
        global_receipts_exists: global_receipts.is_file(),
        global_receipts: global_receipts.to_string_lossy().into_owned(),
        project_receipts,
        agents,
    }
}

pub fn render_doctor_report(report: &DoctorReport) -> String {
    let mut out = String::new();
    out.push_str(&format!(
        "open-rattle doctor (v{})\n────────────────────────\n",
        report.version
    ));
    out.push_str(&format!("Binary        : {}\n", report.binary));
    out.push_str(&format!(
        "Config        : {}\n",
        report
            .config_source
            .as_deref()
            .unwrap_or("(built-in standard defaults)")
    ));
    out.push_str(&format!(
        "Mode          : {} (worktree_only={}, ensures={}, forbid={})\n",
        report.mode, report.worktree_only, report.ensures_count, report.forbid_count
    ));
    if report.bypass_active {
        out.push_str("WARNING       : OPEN_RATTLE_BYPASS=1 is active!\n");
    }
    out.push_str(&format!(
        "Receipts      : {} ({})\n",
        report.global_receipts,
        if report.global_receipts_exists {
            "present"
        } else {
            "not created yet"
        }
    ));
    if let Some(ref p) = report.project_receipts {
        out.push_str(&format!("Project ledger: {p}\n"));
    }

    out.push_str("\nAgents:\n");
    for a in &report.agents {
        let proj = if a.project_installed { "yes" } else { "no" };
        let glob = if a.global_installed { "yes" } else { "no" };
        out.push_str(&format!(
            "  {:<10} project={:<3}  global={:<3}\n",
            a.agent, proj, glob
        ));
    }
    out
}
