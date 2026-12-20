use crate::cli::Mode;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

pub const CONFIG_FILE_NAME: &str = "rattle.toml";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RattleConfig {
    #[serde(default)]
    pub mode: Mode,
    #[serde(default)]
    pub requires: RequiresConfig,
    #[serde(default)]
    pub ensures: Vec<EnsureRule>,
    #[serde(default)]
    pub circuit_breaker: CircuitBreakerConfig,
}

impl Default for RattleConfig {
    fn default() -> Self {
        Self {
            mode: Mode::Standard,
            requires: RequiresConfig::default(),
            ensures: Vec::new(),
            circuit_breaker: CircuitBreakerConfig::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RequiresConfig {
    #[serde(default = "default_true")]
    pub worktree_only: bool,
    #[serde(default = "default_protected_branches")]
    pub protected_branches: Vec<String>,
    #[serde(default)]
    pub forbid: Vec<String>,
    #[serde(default = "default_protected_paths")]
    pub protected_paths: Vec<String>,
}

impl Default for RequiresConfig {
    fn default() -> Self {
        Self {
            worktree_only: true,
            protected_branches: default_protected_branches(),
            forbid: Vec::new(),
            protected_paths: default_protected_paths(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EnsureRule {
    pub name: String,
    pub cmd: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cwd: Option<String>,
    #[serde(default)]
    pub expect_exit: i32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expect_stdout_contains: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expect_stdout_eq: Option<String>,
    #[serde(default = "default_item_timeout")]
    pub timeout_secs: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CircuitBreakerConfig {
    #[serde(default = "default_max_consecutive_blocks")]
    pub max_consecutive_blocks: usize,
    #[serde(default = "default_total_ensures_budget")]
    pub total_ensures_budget_secs: u64,
}

impl Default for CircuitBreakerConfig {
    fn default() -> Self {
        Self {
            max_consecutive_blocks: default_max_consecutive_blocks(),
            total_ensures_budget_secs: default_total_ensures_budget(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct LoadedConfig {
    pub config: RattleConfig,
    pub source_path: Option<PathBuf>,
    pub project_root: Option<PathBuf>,
}

fn default_true() -> bool {
    true
}

fn default_protected_branches() -> Vec<String> {
    vec!["main".to_string(), "master".to_string()]
}

fn default_protected_paths() -> Vec<String> {
    vec![
        ".env".to_string(),
        ".env.*".to_string(),
        "**/*.pem".to_string(),
        "**/*.key".to_string(),
    ]
}

fn default_item_timeout() -> u64 {
    10
}

fn default_max_consecutive_blocks() -> usize {
    3
}

fn default_total_ensures_budget() -> u64 {
    20
}

pub fn global_config_path() -> Option<PathBuf> {
    if let Ok(custom) = std::env::var("OPEN_RATTLE_CONFIG_HOME") {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            return Some(PathBuf::from(trimmed).join(CONFIG_FILE_NAME));
        }
    }
    if let Ok(xdg) = std::env::var("XDG_CONFIG_HOME") {
        let trimmed = xdg.trim();
        if !trimmed.is_empty() {
            return Some(
                PathBuf::from(trimmed)
                    .join("open-rattle")
                    .join(CONFIG_FILE_NAME),
            );
        }
    }
    dirs::home_dir().map(|h| h.join(".config").join("open-rattle").join(CONFIG_FILE_NAME))
}

/// Find the main repository root when `git_entry` is a linked worktree `.git` file.
pub fn resolve_main_repo_from_git_file(repo_root: &Path, git_entry: &Path) -> Option<PathBuf> {
    let content = fs::read_to_string(git_entry).ok()?;
    let raw_gitdir = content.trim().strip_prefix("gitdir:")?.trim();
    let gitdir = if Path::new(raw_gitdir).is_absolute() {
        PathBuf::from(raw_gitdir)
    } else {
        repo_root.join(raw_gitdir)
    };
    let commondir_file = gitdir.join("commondir");
    let common_dir = if commondir_file.is_file() {
        let rel = fs::read_to_string(&commondir_file).ok()?;
        let rel_path = Path::new(rel.trim());
        if rel_path.is_absolute() {
            rel_path.to_path_buf()
        } else {
            gitdir.join(rel_path)
        }
    } else {
        gitdir.clone()
    };
    let canonical = fs::canonicalize(&common_dir).unwrap_or(common_dir);
    if canonical.file_name().and_then(|s| s.to_str()) == Some(".git") {
        return canonical.parent().map(Path::to_path_buf);
    }
    None
}

/// Walk upward from `start_dir` to locate a project-scoped `rattle.toml`.
pub fn find_project_config(start_dir: &Path) -> Option<PathBuf> {
    let mut probe = if start_dir.is_dir() {
        start_dir.to_path_buf()
    } else {
        start_dir.parent()?.to_path_buf()
    };
    loop {
        let candidate = probe.join(CONFIG_FILE_NAME);
        if candidate.is_file() {
            return Some(candidate);
        }
        let git_entry = probe.join(".git");
        if git_entry.exists() {
            if git_entry.is_file() {
                if let Some(main_root) = resolve_main_repo_from_git_file(&probe, &git_entry) {
                    let main_candidate = main_root.join(CONFIG_FILE_NAME);
                    if main_candidate.is_file() {
                        return Some(main_candidate);
                    }
                }
            }
            return None;
        }
        if !probe.pop() {
            return None;
        }
    }
}

/// Find the nearest directory containing `.git` at or above `start_dir`.
pub fn find_git_root(start_dir: &Path) -> Option<(PathBuf, PathBuf)> {
    let mut probe = if start_dir.is_dir() {
        start_dir.to_path_buf()
    } else {
        start_dir.parent()?.to_path_buf()
    };
    loop {
        let git_entry = probe.join(".git");
        if git_entry.exists() || git_entry.is_symlink() {
            return Some((probe, git_entry));
        }
        if !probe.pop() {
            return None;
        }
    }
}

pub fn load_config(start_dir: &Path) -> LoadedConfig {
    let project_cfg = find_project_config(start_dir);
    let git_root = find_git_root(start_dir).map(|(root, _)| root);

    if let Some(path) = project_cfg {
        if let Ok(text) = fs::read_to_string(&path) {
            if let Ok(config) = toml::from_str::<RattleConfig>(&text) {
                let project_root = path.parent().map(Path::to_path_buf).or(git_root);
                return LoadedConfig {
                    config,
                    source_path: Some(path),
                    project_root,
                };
            }
        }
    }

    if let Some(global_path) = global_config_path() {
        if global_path.is_file() {
            if let Ok(text) = fs::read_to_string(&global_path) {
                if let Ok(config) = toml::from_str::<RattleConfig>(&text) {
                    return LoadedConfig {
                        config,
                        source_path: Some(global_path),
                        project_root: git_root,
                    };
                }
            }
        }
    }

    LoadedConfig {
        config: RattleConfig::default(),
        source_path: None,
        project_root: git_root,
    }
}

#[derive(Debug, Clone)]
pub struct DetectedEnsure {
    pub name: &'static str,
    pub cmd: &'static str,
    pub stack: &'static str,
    pub timeout_secs: u64,
}

pub fn detect_stack_ensures(dir: &Path) -> Vec<DetectedEnsure> {
    let mut rules = Vec::new();

    if dir.join("Cargo.toml").is_file() {
        rules.push(DetectedEnsure {
            name: "cargo-test",
            cmd: "cargo test",
            stack: "Rust",
            timeout_secs: 15,
        });
    }

    let pkg_json = dir.join("package.json");
    if pkg_json.is_file() {
        let has_real_test = fs::read_to_string(&pkg_json)
            .ok()
            .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
            .and_then(|v| {
                v.get("scripts")
                    .and_then(|sc| sc.get("test"))
                    .and_then(|t| t.as_str())
                    .map(|t| !t.trim().is_empty() && !t.contains("no test specified"))
            })
            .unwrap_or(false);

        if has_real_test {
            let cmd = if dir.join("pnpm-lock.yaml").is_file() {
                "pnpm test"
            } else if dir.join("bun.lock").is_file() || dir.join("bun.lockb").is_file() {
                "bun test"
            } else if dir.join("yarn.lock").is_file() {
                "yarn test"
            } else {
                "npm test"
            };
            rules.push(DetectedEnsure {
                name: "node-test",
                cmd,
                stack: "Node.js",
                timeout_secs: 15,
            });
        }
    }

    if dir.join("pyproject.toml").is_file() || dir.join("pytest.ini").is_file() {
        rules.push(DetectedEnsure {
            name: "pytest",
            cmd: "pytest -q",
            stack: "Python",
            timeout_secs: 15,
        });
    }

    if dir.join("go.mod").is_file() {
        rules.push(DetectedEnsure {
            name: "go-test",
            cmd: "go test ./...",
            stack: "Go",
            timeout_secs: 15,
        });
    }

    rules
}

pub fn render_initial_toml(dir: &Path, mode: Mode) -> (String, Vec<String>) {
    let worktree_only = matches!(mode, Mode::Standard | Mode::Strict);
    let detected = detect_stack_ensures(dir);
    let stacks: Vec<String> = detected.iter().map(|d| d.stack.to_string()).collect();

    let mut out = format!(
        "# open-rattle contract configuration\n\
         # Modes: lite | standard | strict | off\n\
         mode = \"{}\"\n\
         \n\
         [requires]\n\
         worktree_only = {}\n\
         protected_branches = [\"main\", \"master\"]\n\
         protected_paths = [\".env\", \".env.*\", \"**/*.pem\", \"**/*.key\"]\n\
         forbid = []\n\
         \n\
         [circuit_breaker]\n\
         max_consecutive_blocks = 3\n\
         total_ensures_budget_secs = 20\n",
        mode.as_str(),
        worktree_only
    );

    if detected.is_empty() {
        out.push_str(
            "\n# Add deterministic post-task verification commands below:\n\
             # [[ensures]]\n\
             # name = \"tests\"\n\
             # cmd = \"echo ok\"\n\
             # expect_exit = 0\n\
             # timeout_secs = 10\n",
        );
    } else {
        for rule in detected {
            out.push_str(&format!(
                "\n[[ensures]]\n\
                 name = \"{}\"\n\
                 cmd = \"{}\"\n\
                 expect_exit = 0\n\
                 timeout_secs = {}\n",
                rule.name, rule.cmd, rule.timeout_secs
            ));
        }
    }

    (out, stacks)
}

pub fn atomic_write_file(path: &Path, contents: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("failed to create directory {}: {e}", parent.display()))?;
    }
    let tmp_name = format!(
        ".{}.tmp-{}",
        path.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("open-rattle"),
        std::process::id()
    );
    let tmp_path = path
        .parent()
        .map(|p| p.join(&tmp_name))
        .unwrap_or_else(|| PathBuf::from(&tmp_name));
    fs::write(&tmp_path, contents)
        .map_err(|e| format!("failed to write temp file {}: {e}", tmp_path.display()))?;
    if let Err(err) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("failed to replace {}: {err}", path.display()));
    }
    Ok(())
}

pub fn init_rattle_toml(
    dir: &Path,
    mode: Mode,
    force: bool,
) -> Result<(PathBuf, Vec<String>), String> {
    let target = dir.join(CONFIG_FILE_NAME);
    if target.exists() && !force {
        return Err(format!(
            "{} already exists (pass --force to overwrite)",
            target.display()
        ));
    }
    let (content, stacks) = render_initial_toml(dir, mode);
    toml::from_str::<RattleConfig>(&content)
        .map_err(|e| format!("internal error generating rattle.toml: {e}"))?;
    atomic_write_file(&target, &content)?;
    Ok((target, stacks))
}

pub fn update_mode(start_dir: &Path, new_mode: Mode) -> Result<PathBuf, String> {
    let target = find_project_config(start_dir)
        .or_else(global_config_path)
        .ok_or_else(|| "could not determine config path".to_string())?;

    let existing = if target.is_file() {
        fs::read_to_string(&target)
            .map_err(|e| format!("failed to read {}: {e}", target.display()))?
    } else {
        String::new()
    };

    let updated = if existing.is_empty() {
        format!("mode = \"{}\"\n", new_mode.as_str())
    } else {
        let mode_re = regex::Regex::new(r#"(?m)^\s*mode\s*=\s*"[^"]*"\s*$"#)
            .map_err(|e| format!("regex error: {e}"))?;
        let replacement = format!("mode = \"{}\"", new_mode.as_str());
        if mode_re.is_match(&existing) {
            mode_re.replace(&existing, replacement).into_owned()
        } else {
            format!("mode = \"{}\"\n{existing}", new_mode.as_str())
        }
    };

    toml::from_str::<RattleConfig>(&updated)
        .map_err(|e| format!("updated config would be invalid TOML: {e}"))?;
    atomic_write_file(&target, &updated)?;
    Ok(target)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(label: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "open-rattle-cfg-{label}-{}-{nanos}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn detects_multiple_stacks() {
        let dir = temp_dir("stacks");
        fs::write(dir.join("Cargo.toml"), "[package]\nname=\"demo\"\n").unwrap();
        fs::write(
            dir.join("package.json"),
            r#"{"scripts":{"test":"vitest run"}}"#,
        )
        .unwrap();
        fs::write(dir.join("pnpm-lock.yaml"), "").unwrap();
        fs::write(dir.join("pyproject.toml"), "[project]\nname='demo'\n").unwrap();
        fs::write(dir.join("go.mod"), "module example.com/demo\n").unwrap();

        let rules = detect_stack_ensures(&dir);
        let names: Vec<&str> = rules.iter().map(|r| r.cmd).collect();
        assert_eq!(
            names,
            vec!["cargo test", "pnpm test", "pytest -q", "go test ./..."]
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn init_and_update_mode_roundtrip() {
        let dir = temp_dir("mode");
        let (path, _) = init_rattle_toml(&dir, Mode::Standard, false).unwrap();
        assert!(init_rattle_toml(&dir, Mode::Strict, false).is_err());

        let loaded = load_config(&dir);
        assert_eq!(loaded.config.mode, Mode::Standard);
        assert_eq!(loaded.source_path.as_deref(), Some(path.as_path()));

        update_mode(&dir, Mode::Strict).unwrap();
        assert_eq!(load_config(&dir).config.mode, Mode::Strict);
        let _ = fs::remove_dir_all(&dir);
    }
}
