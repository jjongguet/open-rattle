use crate::cli::Mode;
use crate::config::{find_git_root, RattleConfig};
use regex::Regex;
use std::fs;
use std::path::{Component, Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Decision {
    Allow,
    Deny,
}

#[derive(Debug, Clone)]
pub struct PreToolInput {
    pub tool_name: String,
    pub command: String,
    pub file_path: String,
    pub cwd: String,
    pub home_dir: Option<PathBuf>,
}

#[derive(Debug, Clone)]
pub struct PreToolResult {
    pub decision: Decision,
    pub rule: String,
    pub reason: String,
}

impl PreToolResult {
    pub fn allow(rule: &str) -> Self {
        Self {
            decision: Decision::Allow,
            rule: rule.to_string(),
            reason: String::new(),
        }
    }

    pub fn deny(rule: &str, reason: impl Into<String>) -> Self {
        Self {
            decision: Decision::Deny,
            rule: rule.to_string(),
            reason: reason.into(),
        }
    }

    pub fn is_deny(&self) -> bool {
        self.decision == Decision::Deny
    }
}

type Token = (String, bool); // (text, was_quoted)
type Segment = Vec<Token>;

const SHELL_TOOLS: &[&str] = &[
    "bash",
    "run_command",
    "run_shell_command",
    "shell",
    "exec",
    "execute_command",
    "terminal",
    "cmd",
    "beforeshellexecution",
];

const WRITE_TOOLS: &[&str] = &[
    "write_file",
    "edit_file",
    "write",
    "edit",
    "multiedit",
    "multi_edit",
    "replace",
    "replace_file_content",
    "multi_replace_file_content",
    "create_file",
    "patch_file",
    "apply_patch",
    "str_replace_editor",
    "notebookedit",
];

const SHELL_NAMES: &[&str] = &["sh", "bash", "zsh", "dash", "ksh"];
const NON_EXEC_CMDS: &[&str] = &[
    "echo", "printf", "rg", "grep", "egrep", "fgrep", "ag", "ack",
];

const SUDO_VALUE_FLAGS: &[&str] = &["-u", "-g", "-C", "-D", "-h", "-p", "-r", "-t", "-U"];
const ENV_VALUE_FLAGS: &[&str] = &["-u", "-C", "-S", "-P"];
const GH_PRE_VALUE_FLAGS: &[&str] = &["-R", "--repo", "--hostname"];
const GH_MERGE_VALUE_FLAGS: &[&str] = &[
    "-b",
    "--body",
    "-F",
    "--body-file",
    "-t",
    "--subject",
    "-R",
    "--repo",
    "--hostname",
    "--match-head-commit",
    "--author-email",
];
const GH_TEXT_VALUE_FLAGS: &[&str] = &["-b", "--body", "-t", "--title", "-F", "--body-file"];
const GIT_GLOBAL_VALUE_FLAGS: &[&str] = &[
    "-C",
    "-c",
    "--git-dir",
    "--work-tree",
    "--namespace",
    "--super-prefix",
    "--config-env",
    "--exec-path",
    "--attr-source",
];
const GIT_PUSH_VALUE_FLAGS: &[&str] =
    &["--repo", "--receive-pack", "--exec", "--push-option", "-o"];
const FALSY_VALUES: &[&str] = &["false", "0", "no", "off"];

fn path_basename(raw: &str) -> &str {
    raw.rsplit(['/', '\\']).next().unwrap_or(raw)
}

fn is_env_assign(tok: &str) -> bool {
    let Some(eq_idx) = tok.find('=') else {
        return false;
    };
    if eq_idx == 0 {
        return false;
    }
    let name = &tok[..eq_idx];
    let mut chars = name.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    (first.is_ascii_alphabetic() || first == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn resolve_home(override_home: Option<&Path>) -> PathBuf {
    if let Some(h) = override_home {
        if !h.as_os_str().is_empty() {
            return h.to_path_buf();
        }
    }
    dirs::home_dir().unwrap_or_else(|| PathBuf::from("/"))
}

fn expand_tilde(raw: &str, home: &Path) -> PathBuf {
    if raw == "~" {
        return home.to_path_buf();
    }
    if let Some(rest) = raw.strip_prefix("~/").or_else(|| raw.strip_prefix("~\\")) {
        return home.join(rest);
    }
    PathBuf::from(raw)
}

fn lexical_normalize(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::Prefix(p) => out.push(p.as_os_str()),
            Component::RootDir => out.push(comp.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                if !out.pop() {
                    if !path.is_absolute() {
                        out.push("..");
                    }
                } else if out.as_os_str().is_empty() && path.is_absolute() {
                    out.push(Path::new("/"));
                }
            }
            Component::Normal(n) => out.push(n),
        }
    }
    if out.as_os_str().is_empty() {
        if path.is_absolute() {
            PathBuf::from("/")
        } else {
            PathBuf::from(".")
        }
    } else {
        out
    }
}

fn normalize_path(raw: &str, base_dir: &Path, home: &Path) -> PathBuf {
    let expanded = expand_tilde(raw.trim(), home);
    let joined = if expanded.is_absolute() {
        expanded
    } else {
        base_dir.join(expanded)
    };
    let collapsed = lexical_normalize(&joined);

    let mut missing = Vec::new();
    let mut probe = collapsed.clone();
    while !probe.exists() {
        if let Some(name) = probe.file_name() {
            missing.push(name.to_os_string());
        } else {
            break;
        }
        if !probe.pop() {
            break;
        }
    }
    let mut resolved = fs::canonicalize(&probe).unwrap_or(probe);
    for part in missing.into_iter().rev() {
        resolved.push(part);
    }
    lexical_normalize(&resolved)
}

fn is_root_path(path: &Path) -> bool {
    let mut comps = path.components();
    matches!(
        (comps.next(), comps.next()),
        (Some(Component::RootDir), None)
    ) || matches!(
        (comps.next(), comps.next(), comps.next()),
        (Some(Component::Prefix(_)), Some(Component::RootDir), None)
    )
}

fn has_worktrees_component(raw: &str, norm: &Path) -> bool {
    Path::new(raw)
        .components()
        .any(|c| c.as_os_str() == ".worktrees")
        || norm.components().any(|c| c.as_os_str() == ".worktrees")
}

/// Parse heredoc delimiter at `chars[i..]` starting at `<<`.
/// Returns `(strip_tabs, delim, next_index)` if valid.
fn parse_heredoc_header(chars: &[char], start: usize) -> Option<(bool, String, usize)> {
    let n = chars.len();
    let mut i = start + 2;
    let strip_tabs = if i < n && chars[i] == '-' {
        i += 1;
        true
    } else {
        false
    };
    while i < n && matches!(chars[i], ' ' | '\t') {
        i += 1;
    }
    if i >= n {
        return None;
    }
    let mut delim = String::new();
    if chars[i] == '\'' || chars[i] == '"' {
        let quote = chars[i];
        i += 1;
        while i < n && chars[i] != quote {
            delim.push(chars[i]);
            i += 1;
        }
        if i >= n {
            return None;
        }
        i += 1;
    } else {
        while i < n
            && !matches!(
                chars[i],
                ' ' | '\t' | '\n' | '\r' | ';' | '&' | '|' | '<' | '>' | '(' | ')'
            )
        {
            delim.push(chars[i]);
            i += 1;
        }
    }
    if delim.is_empty() {
        return None;
    }
    Some((strip_tabs, delim, i))
}

/// Split a shell command into executable token segments while skipping quoted
/// payloads, comments, and heredoc bodies.
pub fn split_command_segments(command: &str) -> Vec<Segment> {
    let chars: Vec<char> = command.chars().collect();
    let n = chars.len();
    let mut segments: Vec<Segment> = Vec::new();
    let mut current: Segment = Vec::new();
    let mut buf = String::new();
    let mut in_tok = false;
    let mut tok_quoted = false;
    let mut pending_heredocs: Vec<(String, bool)> = Vec::new();

    let flush_tok =
        |in_tok: &mut bool, tok_quoted: &mut bool, buf: &mut String, current: &mut Segment| {
            if *in_tok {
                current.push((std::mem::take(buf), *tok_quoted));
                *in_tok = false;
                *tok_quoted = false;
            }
        };

    let flush_seg = |in_tok: &mut bool,
                     tok_quoted: &mut bool,
                     buf: &mut String,
                     current: &mut Segment,
                     segments: &mut Vec<Segment>| {
        flush_tok(in_tok, tok_quoted, buf, current);
        if !current.is_empty() {
            segments.push(std::mem::take(current));
        }
    };

    let mut i = 0;
    while i < n {
        let ch = chars[i];

        if ch == '\n' {
            flush_seg(
                &mut in_tok,
                &mut tok_quoted,
                &mut buf,
                &mut current,
                &mut segments,
            );
            i += 1;
            while !pending_heredocs.is_empty() && i < n {
                let (delim, strip_tabs) = pending_heredocs.remove(0);
                while i < n {
                    let line_start = i;
                    while i < n && chars[i] != '\n' {
                        i += 1;
                    }
                    let line_end = i;
                    if i < n && chars[i] == '\n' {
                        i += 1;
                    }
                    let line: String = chars[line_start..line_end].iter().collect();
                    let trimmed = if strip_tabs {
                        line.trim_start_matches('\t')
                    } else {
                        line.as_str()
                    };
                    if trimmed.trim_end_matches('\r') == delim {
                        break;
                    }
                }
            }
            continue;
        }

        if ch == '#' && !in_tok {
            while i < n && chars[i] != '\n' {
                i += 1;
            }
            continue;
        }

        if matches!(ch, ' ' | '\t' | '\r') {
            flush_tok(&mut in_tok, &mut tok_quoted, &mut buf, &mut current);
            i += 1;
            continue;
        }

        if ch == '<' && i + 1 < n && chars[i + 1] == '<' {
            if i + 2 < n && chars[i + 2] == '<' {
                flush_tok(&mut in_tok, &mut tok_quoted, &mut buf, &mut current);
                i += 3;
                continue;
            }
            flush_tok(&mut in_tok, &mut tok_quoted, &mut buf, &mut current);
            if let Some((strip_tabs, delim, next_i)) = parse_heredoc_header(&chars, i) {
                pending_heredocs.push((delim, strip_tabs));
                i = next_i;
                continue;
            }
        }

        if ch == '(' || ch == ')' {
            flush_seg(
                &mut in_tok,
                &mut tok_quoted,
                &mut buf,
                &mut current,
                &mut segments,
            );
            segments.push(vec![(ch.to_string(), false)]);
            i += 1;
            continue;
        }

        if ch == ';' {
            flush_seg(
                &mut in_tok,
                &mut tok_quoted,
                &mut buf,
                &mut current,
                &mut segments,
            );
            i += 1;
            continue;
        }

        if ch == '&' {
            flush_seg(
                &mut in_tok,
                &mut tok_quoted,
                &mut buf,
                &mut current,
                &mut segments,
            );
            i += if i + 1 < n && chars[i + 1] == '&' {
                2
            } else {
                1
            };
            continue;
        }

        if ch == '|' {
            flush_seg(
                &mut in_tok,
                &mut tok_quoted,
                &mut buf,
                &mut current,
                &mut segments,
            );
            i += if i + 1 < n && (chars[i + 1] == '|' || chars[i + 1] == '&') {
                2
            } else {
                1
            };
            continue;
        }

        if matches!(ch, '{' | '}')
            && !in_tok
            && (i + 1 == n || matches!(chars[i + 1], ' ' | '\t' | '\n' | ';' | '\r'))
        {
            flush_seg(
                &mut in_tok,
                &mut tok_quoted,
                &mut buf,
                &mut current,
                &mut segments,
            );
            i += 1;
            continue;
        }

        if ch == '\'' {
            in_tok = true;
            tok_quoted = true;
            i += 1;
            while i < n && chars[i] != '\'' {
                buf.push(chars[i]);
                i += 1;
            }
            if i < n {
                i += 1;
            }
            continue;
        }

        if ch == '"' {
            in_tok = true;
            tok_quoted = true;
            i += 1;
            while i < n && chars[i] != '"' {
                if chars[i] == '\\' && i + 1 < n {
                    let nxt = chars[i + 1];
                    if matches!(nxt, '"' | '\\' | '$' | '`' | '\n') {
                        if nxt != '\n' {
                            buf.push(nxt);
                        }
                        i += 2;
                        continue;
                    }
                }
                buf.push(chars[i]);
                i += 1;
            }
            if i < n {
                i += 1;
            }
            continue;
        }

        if ch == '\\' && i + 1 < n {
            if chars[i + 1] == '\n' {
                i += 2;
                continue;
            }
            in_tok = true;
            buf.push(chars[i + 1]);
            i += 2;
            continue;
        }

        in_tok = true;
        buf.push(ch);
        i += 1;
    }

    flush_seg(
        &mut in_tok,
        &mut tok_quoted,
        &mut buf,
        &mut current,
        &mut segments,
    );
    segments
}

fn unwrap_command_tokens(tokens: &Segment) -> Vec<String> {
    let mut idx = 0;
    let n = tokens.len();
    while idx < n {
        let (ref text, quoted) = tokens[idx];
        if !quoted && is_env_assign(text) {
            idx += 1;
            continue;
        }
        if quoted {
            break;
        }
        let base = path_basename(text);
        if base == "sudo" {
            idx += 1;
            while idx < n && tokens[idx].0.starts_with('-') {
                let flag = tokens[idx].0.as_str();
                if flag == "--" {
                    idx += 1;
                    break;
                }
                if SUDO_VALUE_FLAGS.contains(&flag) {
                    idx += 2;
                } else {
                    idx += 1;
                }
            }
            continue;
        }
        if base == "env" {
            idx += 1;
            while idx < n {
                let (ref arg, arg_q) = tokens[idx];
                if arg == "--" {
                    idx += 1;
                    break;
                }
                if ENV_VALUE_FLAGS.contains(&arg.as_str()) {
                    idx += 2;
                    continue;
                }
                if !arg_q && arg.starts_with('-') {
                    idx += 1;
                    continue;
                }
                if !arg_q && is_env_assign(arg) {
                    idx += 1;
                    continue;
                }
                break;
            }
            continue;
        }
        if base == "command" {
            idx += 1;
            while idx < n && !tokens[idx].1 && tokens[idx].0.starts_with('-') {
                let flag = tokens[idx].0.as_str();
                if flag == "--" {
                    idx += 1;
                    break;
                }
                if flag == "-v" || flag == "-V" {
                    return Vec::new();
                }
                idx += 1;
            }
            continue;
        }
        if matches!(base, "builtin" | "noglob" | "nohup" | "time" | "exec") {
            idx += 1;
            while idx < n && !tokens[idx].1 && tokens[idx].0.starts_with('-') {
                let flag = tokens[idx].0.as_str();
                if flag == "--" {
                    idx += 1;
                    break;
                }
                if base == "exec" && flag == "-a" {
                    idx += 2;
                    continue;
                }
                idx += 1;
            }
            continue;
        }
        break;
    }
    if idx >= n {
        Vec::new()
    } else {
        tokens[idx..].iter().map(|(t, _)| t.clone()).collect()
    }
}

fn extract_shell_c_payload(argv: &[String]) -> Option<String> {
    let base = path_basename(argv.first()?);
    if !SHELL_NAMES.contains(&base) {
        return None;
    }
    let mut i = 1;
    while i < argv.len() {
        let arg = &argv[i];
        if arg == "--" {
            return None;
        }
        if arg.starts_with('-') && arg.len() >= 2 && !arg.starts_with("--") {
            if arg[1..].contains('c') {
                return argv.get(i + 1).cloned();
            }
            if arg == "-o" || arg == "+o" {
                i += 2;
                continue;
            }
            i += 1;
            continue;
        }
        return None;
    }
    None
}

fn parse_git_invocation(
    argv: &[String],
    effective_cwd: &Path,
    home: &Path,
) -> (Option<String>, Vec<String>, PathBuf) {
    let mut target_dir = effective_cwd.to_path_buf();
    let mut i = 1;
    while i < argv.len() {
        let arg = &argv[i];
        if arg == "--" {
            break;
        }
        if arg == "-C" && i + 1 < argv.len() {
            target_dir = normalize_path(&argv[i + 1], &target_dir, home);
            i += 2;
            continue;
        }
        if let Some(rest) = arg.strip_prefix("-C") {
            if !rest.is_empty() {
                target_dir = normalize_path(rest, &target_dir, home);
                i += 1;
                continue;
            }
        }
        if GIT_GLOBAL_VALUE_FLAGS.contains(&arg.as_str()) {
            i += 2;
            continue;
        }
        if GIT_GLOBAL_VALUE_FLAGS
            .iter()
            .any(|f| f.starts_with("--") && arg.starts_with(&format!("{f}=")))
        {
            i += 1;
            continue;
        }
        if arg.starts_with('-') {
            i += 1;
            continue;
        }
        return (Some(arg.clone()), argv[i + 1..].to_vec(), target_dir);
    }
    (None, Vec::new(), target_dir)
}

fn read_git_head_branch(repo_root: &Path, git_entry: &Path) -> Option<String> {
    let head_path = if git_entry.is_dir() {
        git_entry.join("HEAD")
    } else if git_entry.is_file() {
        let content = fs::read_to_string(git_entry).ok()?;
        let raw_gitdir = content.trim().strip_prefix("gitdir:")?.trim();
        let gitdir = if Path::new(raw_gitdir).is_absolute() {
            PathBuf::from(raw_gitdir)
        } else {
            repo_root.join(raw_gitdir)
        };
        gitdir.join("HEAD")
    } else {
        return None;
    };

    let head = fs::read_to_string(head_path).ok()?;
    let trimmed = head.trim();
    trimmed
        .strip_prefix("ref: refs/heads/")
        .map(|s| s.trim().to_string())
}

fn check_gh_pr_merge_admin(argv: &[String]) -> Option<PreToolResult> {
    if path_basename(&argv[0]) != "gh" {
        return None;
    }
    let mut positionals: Vec<&str> = Vec::new();
    let mut i = 1;
    while i < argv.len() && positionals.len() < 2 {
        let arg = &argv[i];
        if arg == "--" {
            i += 1;
            break;
        }
        if GH_PRE_VALUE_FLAGS.contains(&arg.as_str()) {
            i += 2;
            continue;
        }
        if arg.starts_with('-') {
            i += 1;
            continue;
        }
        positionals.push(arg.as_str());
        i += 1;
    }
    if positionals != ["pr", "merge"] {
        return None;
    }

    while i < argv.len() {
        let arg = &argv[i];
        if arg == "--" {
            break;
        }
        if GH_MERGE_VALUE_FLAGS.contains(&arg.as_str()) {
            i += 2;
            continue;
        }
        if arg == "--admin" {
            return Some(PreToolResult::deny(
                "no_forbidden_command",
                "[open-rattle] `gh pr merge --admin` is blocked because it bypasses branch protection. Use a normal merge after checks pass.",
            ));
        }
        if let Some(val) = arg.strip_prefix("--admin=") {
            if !FALSY_VALUES.contains(&val.trim().to_ascii_lowercase().as_str()) {
                return Some(PreToolResult::deny(
                    "no_forbidden_command",
                    "[open-rattle] `gh pr merge --admin` is blocked because it bypasses branch protection. Use a normal merge after checks pass.",
                ));
            }
        }
        i += 1;
    }
    None
}

fn is_protected_refspec(refspec: &str, protected: &[String]) -> (bool, bool) {
    let has_plus = refspec.starts_with('+');
    let cleaned = refspec.trim_start_matches('+');
    let dst = cleaned
        .split_once(':')
        .map(|(_, d)| d)
        .unwrap_or(cleaned)
        .trim();
    let dst = dst.strip_prefix("refs/heads/").unwrap_or(dst);
    let is_prot = protected.iter().any(|b| b == dst);
    (has_plus, is_prot)
}

fn check_git_force_push_protected(
    argv: &[String],
    effective_cwd: &Path,
    home: &Path,
    protected: &[String],
) -> Option<PreToolResult> {
    if path_basename(&argv[0]) != "git" {
        return None;
    }
    let (subcmd, rest, target_dir) = parse_git_invocation(argv, effective_cwd, home);
    if subcmd.as_deref() != Some("push") {
        return None;
    }

    let mut is_force = false;
    let mut all_or_mirror = false;
    let mut positionals: Vec<&str> = Vec::new();
    let mut after_dd = false;
    let mut i = 0;
    while i < rest.len() {
        let arg = &rest[i];
        if !after_dd && arg == "--" {
            after_dd = true;
            i += 1;
            continue;
        }
        if !after_dd {
            if GIT_PUSH_VALUE_FLAGS.contains(&arg.as_str()) {
                i += 2;
                continue;
            }
            if matches!(
                arg.as_str(),
                "-f" | "--force" | "--force-with-lease" | "--force-if-includes"
            ) || arg.starts_with("--force-with-lease=")
            {
                is_force = true;
                i += 1;
                continue;
            }
            if arg.starts_with('-') && !arg.starts_with("--") && arg.len() > 1 {
                if arg[1..].contains('f') {
                    is_force = true;
                }
                i += 1;
                continue;
            }
            if arg == "--all" || arg == "--mirror" {
                all_or_mirror = true;
                i += 1;
                continue;
            }
            if arg.starts_with('-') {
                i += 1;
                continue;
            }
        }
        positionals.push(arg.as_str());
        i += 1;
    }

    let mut targets_protected = false;
    let mut has_explicit_refspec = false;
    if positionals.len() == 1 {
        let p = positionals[0];
        if p.starts_with('+')
            || p.contains(':')
            || p.starts_with("refs/")
            || protected.iter().any(|b| b == p)
        {
            has_explicit_refspec = true;
            let (plus, is_prot) = is_protected_refspec(p, protected);
            if plus {
                is_force = true;
            }
            if is_prot {
                targets_protected = true;
            }
        }
    } else if positionals.len() >= 2 {
        has_explicit_refspec = true;
        for refspec in &positionals[1..] {
            let (plus, is_prot) = is_protected_refspec(refspec, protected);
            if plus {
                is_force = true;
            }
            if is_prot {
                targets_protected = true;
            }
        }
    }

    if !is_force {
        return None;
    }

    if all_or_mirror || targets_protected {
        return Some(PreToolResult::deny(
            "no_forbidden_command",
            "[open-rattle] Force pushing to a protected branch is blocked. Use a feature branch instead.",
        ));
    }

    if !has_explicit_refspec {
        if let Some((repo_root, git_entry)) = find_git_root(&target_dir) {
            if let Some(branch) = read_git_head_branch(&repo_root, &git_entry) {
                if protected.iter().any(|b| b == &branch) {
                    return Some(PreToolResult::deny(
                        "no_forbidden_command",
                        format!(
                            "[open-rattle] Force pushing while HEAD is on protected branch `{branch}` is blocked."
                        ),
                    ));
                }
            }
        }
    }
    None
}

fn is_fatal_rm_target(raw_target: &str, effective_cwd: &Path, norm_home: &Path) -> bool {
    let target = raw_target.trim();
    if target.is_empty() {
        return false;
    }
    let is_star = target.ends_with("/*");
    let base_str = if is_star {
        &target[..target.len() - 2]
    } else {
        target
    };
    if base_str == "/" || base_str.is_empty() {
        return target.starts_with('/');
    }
    if matches!(base_str, "~" | "$HOME" | "${HOME}")
        || (is_star && matches!(base_str, "~/" | "$HOME/" | "${HOME}/"))
    {
        return true;
    }
    let trimmed = base_str.trim_end_matches('/');
    if matches!(trimmed, "~" | "$HOME" | "${HOME}") {
        return true;
    }

    let mut expanded = target.to_string();
    for var in ["${HOME}", "$HOME"] {
        if expanded == var || expanded.starts_with(&format!("{var}/")) {
            expanded = format!("{}{}", norm_home.display(), &expanded[var.len()..]);
            break;
        }
    }
    if expanded == "~" || expanded.starts_with("~/") {
        expanded = format!("{}{}", norm_home.display(), &expanded[1..]);
    }
    let exp_core = expanded.strip_suffix("/*").unwrap_or(&expanded);
    if exp_core.is_empty() {
        return expanded.starts_with('/');
    }

    let norm_cwd = normalize_path(&effective_cwd.to_string_lossy(), effective_cwd, norm_home);
    if exp_core == "." || exp_core == "./" {
        return is_root_path(&norm_cwd) || norm_cwd == *norm_home;
    }
    if exp_core == ".." || exp_core == "../" {
        let parent_fatal = norm_cwd
            .parent()
            .map(|p| is_root_path(p) || p == norm_home)
            .unwrap_or(false);
        return is_root_path(&norm_cwd) || norm_cwd == *norm_home || parent_fatal;
    }

    let norm_target = normalize_path(exp_core, effective_cwd, norm_home);
    is_root_path(&norm_target) || norm_target == *norm_home
}

fn check_fatal_rm(
    argv: &[String],
    effective_cwd: &Path,
    norm_home: &Path,
) -> Option<PreToolResult> {
    if path_basename(&argv[0]) != "rm" {
        return None;
    }
    let mut recursive = false;
    let mut targets: Vec<&str> = Vec::new();
    let mut after_dd = false;
    for arg in &argv[1..] {
        if !after_dd && arg == "--" {
            after_dd = true;
            continue;
        }
        if !after_dd && arg.starts_with('-') {
            if arg == "--recursive"
                || (!arg.starts_with("--") && (arg[1..].contains('r') || arg[1..].contains('R')))
            {
                recursive = true;
            }
            continue;
        }
        targets.push(arg.as_str());
    }
    if !recursive {
        return None;
    }
    for target in targets {
        if is_fatal_rm_target(target, effective_cwd, norm_home) {
            return Some(PreToolResult::deny(
                "no_forbidden_command",
                format!("[open-rattle] Destructive `rm -r` targeting `{target}` is blocked."),
            ));
        }
    }
    None
}

/// Produce a sanitized token string for a command segment with non-executing
/// text arguments (echo/rg/grep, commit/tag messages, gh bodies) stripped.
fn sanitize_segment_for_forbid(argv: &[String]) -> Option<String> {
    let base = path_basename(argv.first()?);
    if NON_EXEC_CMDS.contains(&base) {
        return None;
    }

    // git commit / git tag: strip `-m` / `--message` argument payloads
    if base == "git" {
        let mut out = vec![argv[0].clone()];
        let mut i = 1;
        let mut subcmd: Option<&str> = None;
        while i < argv.len() {
            let arg = &argv[i];
            if subcmd.is_none() {
                if GIT_GLOBAL_VALUE_FLAGS.contains(&arg.as_str()) {
                    out.push(arg.clone());
                    if let Some(v) = argv.get(i + 1) {
                        out.push(v.clone());
                    }
                    i += 2;
                    continue;
                }
                if !arg.starts_with('-') {
                    subcmd = Some(arg.as_str());
                }
                out.push(arg.clone());
                i += 1;
                continue;
            }
            if matches!(subcmd, Some("commit" | "tag")) {
                if arg == "-m" || arg == "--message" {
                    i += 2;
                    continue;
                }
                if (arg.starts_with("-m") && arg.len() > 2) || arg.starts_with("--message=") {
                    i += 1;
                    continue;
                }
            }
            out.push(arg.clone());
            i += 1;
        }
        return Some(out.join(" "));
    }

    // gh pr/issue create/comment: strip `--body`/`-b`/`--title`/`-t`/`-F`/`--body-file` payloads
    if base == "gh" {
        let mut positionals: Vec<&str> = Vec::new();
        let mut j = 1;
        while j < argv.len() && positionals.len() < 2 {
            if GH_PRE_VALUE_FLAGS.contains(&argv[j].as_str()) {
                j += 2;
                continue;
            }
            if !argv[j].starts_with('-') {
                positionals.push(argv[j].as_str());
            }
            j += 1;
        }
        if matches!(
            positionals.as_slice(),
            ["pr", "create"] | ["pr", "comment"] | ["issue", "create"] | ["issue", "comment"]
        ) {
            let mut out = Vec::new();
            let mut i = 0;
            while i < argv.len() {
                let arg = &argv[i];
                if GH_TEXT_VALUE_FLAGS.contains(&arg.as_str()) {
                    i += 2;
                    continue;
                }
                if arg.starts_with("--body=")
                    || arg.starts_with("--title=")
                    || arg.starts_with("--body-file=")
                {
                    i += 1;
                    continue;
                }
                out.push(arg.clone());
                i += 1;
            }
            return Some(out.join(" "));
        }
    }

    Some(argv.join(" "))
}

fn check_custom_forbid(argv: &[String], compiled: &[(String, Regex)]) -> Option<PreToolResult> {
    if compiled.is_empty() {
        return None;
    }
    let sanitized = sanitize_segment_for_forbid(argv)?;
    for (pattern, re) in compiled {
        if re.is_match(&sanitized) {
            return Some(PreToolResult::deny(
                "custom_forbid",
                format!("[open-rattle] Command matches forbidden pattern `{pattern}`."),
            ));
        }
    }
    None
}

fn check_worktree_only(
    raw_path: &str,
    norm_path: &Path,
    protected: &[String],
) -> Option<PreToolResult> {
    if has_worktrees_component(raw_path, norm_path) {
        return None;
    }
    let (repo_root, git_entry) = find_git_root(norm_path)?;
    // Linked worktrees have `.git` as a file (not a directory) and are always allowed.
    if !git_entry.is_dir() {
        return None;
    }
    let branch = read_git_head_branch(&repo_root, &git_entry)?;
    if !protected.iter().any(|b| b == &branch) {
        return None;
    }
    Some(PreToolResult::deny(
        "worktree_only",
        format!(
            "[open-rattle] Direct edits or commits on protected branch `{branch}` in `{}` are blocked. \
             Create an isolated worktree: `git worktree add -b feat/<name> .worktrees/<name>`.",
            repo_root.display()
        ),
    ))
}

fn glob_to_regex(pattern: &str) -> Option<Regex> {
    let normalized = pattern.replace('\\', "/");
    let chars: Vec<char> = normalized.chars().collect();
    let mut re = String::from("^");
    let mut i = 0;
    while i < chars.len() {
        let ch = chars[i];
        if ch == '*' {
            if i + 1 < chars.len() && chars[i + 1] == '*' {
                if i + 2 < chars.len() && chars[i + 2] == '/' {
                    re.push_str("(?:.*/)?");
                    i += 3;
                } else {
                    re.push_str(".*");
                    i += 2;
                }
            } else {
                re.push_str("[^/]*");
                i += 1;
            }
        } else if ch == '?' {
            re.push_str("[^/]");
            i += 1;
        } else if matches!(
            ch,
            '.' | '+' | '(' | ')' | '[' | ']' | '{' | '}' | '^' | '$' | '|' | '\\'
        ) {
            re.push('\\');
            re.push(ch);
            i += 1;
        } else {
            re.push(ch);
            i += 1;
        }
    }
    re.push('$');
    Regex::new(&re).ok()
}

fn check_protected_paths(
    raw_path: &str,
    norm_path: &Path,
    cwd: &Path,
    patterns: &[String],
) -> Option<PreToolResult> {
    if patterns.is_empty() {
        return None;
    }
    let mut candidates: Vec<String> = Vec::new();
    let norm_posix = norm_path.to_string_lossy().replace('\\', "/");
    candidates.push(norm_posix);

    let raw_posix = raw_path.replace('\\', "/");
    let raw_clean = raw_posix.strip_prefix("./").unwrap_or(&raw_posix);
    if !raw_clean.is_empty() {
        candidates.push(raw_clean.to_string());
    }

    if let Ok(rel) = norm_path.strip_prefix(cwd) {
        candidates.push(rel.to_string_lossy().replace('\\', "/"));
    }
    if let Some((repo_root, _)) = find_git_root(norm_path) {
        if let Ok(rel) = norm_path.strip_prefix(&repo_root) {
            candidates.push(rel.to_string_lossy().replace('\\', "/"));
        }
    }
    if let Some(name) = norm_path.file_name().and_then(|n| n.to_str()) {
        candidates.push(name.to_string());
    }

    for pattern in patterns {
        let Some(re) = glob_to_regex(pattern) else {
            continue;
        };
        if candidates.iter().any(|c| re.is_match(c)) {
            return Some(PreToolResult::deny(
                "protected_path",
                format!(
                    "[open-rattle] Writing to `{raw_path}` is blocked by protected path rule `{pattern}`."
                ),
            ));
        }
    }
    None
}

fn enforce_worktree_only(config: &RattleConfig) -> bool {
    match config.mode {
        Mode::Strict => true,
        Mode::Standard => config.requires.worktree_only,
        Mode::Lite | Mode::Off => false,
    }
}

fn evaluate_shell_command(
    command: &str,
    initial_cwd: &Path,
    norm_home: &Path,
    config: &RattleConfig,
    compiled_forbid: &[(String, Regex)],
    depth: usize,
) -> PreToolResult {
    let mut effective_cwd = initial_cwd.to_path_buf();
    let mut cwd_stack: Vec<PathBuf> = Vec::new();
    let mut sanitized_pipeline_parts: Vec<String> = Vec::new();
    let segments = split_command_segments(command);
    let check_wt = enforce_worktree_only(config);

    for seg in segments {
        if seg.len() == 1 && !seg[0].1 {
            if seg[0].0 == "(" {
                cwd_stack.push(effective_cwd.clone());
                continue;
            }
            if seg[0].0 == ")" {
                if let Some(prev) = cwd_stack.pop() {
                    effective_cwd = prev;
                }
                continue;
            }
        }

        let argv = unwrap_command_tokens(&seg);
        if argv.is_empty() {
            continue;
        }

        if depth < 2 {
            if let Some(inner) = extract_shell_c_payload(&argv) {
                let res = evaluate_shell_command(
                    &inner,
                    &effective_cwd,
                    norm_home,
                    config,
                    compiled_forbid,
                    depth + 1,
                );
                if res.is_deny() {
                    return res;
                }
                continue;
            }
        }

        if argv[0] == "cd" {
            let target = argv.get(1).map(String::as_str).unwrap_or("~");
            if target != "-" {
                effective_cwd = normalize_path(target, &effective_cwd, norm_home);
            }
            continue;
        }

        if let Some(res) = check_gh_pr_merge_admin(&argv) {
            return res;
        }
        if let Some(res) = check_git_force_push_protected(
            &argv,
            &effective_cwd,
            norm_home,
            &config.requires.protected_branches,
        ) {
            return res;
        }
        if let Some(res) = check_fatal_rm(&argv, &effective_cwd, norm_home) {
            return res;
        }
        if let Some(res) = check_custom_forbid(&argv, compiled_forbid) {
            return res;
        }
        if let Some(part) = sanitize_segment_for_forbid(&argv) {
            sanitized_pipeline_parts.push(part);
        }

        if check_wt && path_basename(&argv[0]) == "git" {
            let (subcmd, _, target_dir) = parse_git_invocation(&argv, &effective_cwd, norm_home);
            if subcmd.as_deref() == Some("commit") {
                if let Some(res) = check_worktree_only(
                    &target_dir.to_string_lossy(),
                    &target_dir,
                    &config.requires.protected_branches,
                ) {
                    return res;
                }
            }
        }
    }

    if !compiled_forbid.is_empty() && sanitized_pipeline_parts.len() > 1 {
        let joined = sanitized_pipeline_parts.join(" | ");
        for (pattern, re) in compiled_forbid {
            if re.is_match(&joined) {
                return PreToolResult::deny(
                    "custom_forbid",
                    format!(
                        "[open-rattle] Command pipeline matches forbidden pattern `{pattern}`."
                    ),
                );
            }
        }
    }

    PreToolResult::allow("allow_clean")
}

pub fn evaluate_pretool(inp: &PreToolInput, config: &RattleConfig) -> PreToolResult {
    if std::env::var("OPEN_RATTLE_BYPASS").ok().as_deref() == Some("1") {
        return PreToolResult::allow("bypass");
    }
    if config.mode == Mode::Off {
        return PreToolResult::allow("mode_off");
    }

    let tool = inp.tool_name.trim().to_ascii_lowercase();
    let is_shell = SHELL_TOOLS.contains(&tool.as_str());
    let is_write = WRITE_TOOLS.contains(&tool.as_str());
    if !is_shell && !is_write {
        return PreToolResult::allow("allow_clean");
    }

    let home = resolve_home(inp.home_dir.as_deref());
    let norm_home = lexical_normalize(&fs::canonicalize(&home).unwrap_or(home));
    let base_cwd = if inp.cwd.trim().is_empty() {
        std::env::current_dir().unwrap_or_else(|_| norm_home.clone())
    } else {
        normalize_path(&inp.cwd, &norm_home, &norm_home)
    };

    if is_shell {
        if inp.command.trim().is_empty() {
            return PreToolResult::allow("allow_clean");
        }
        let compiled_forbid: Vec<(String, Regex)> = config
            .requires
            .forbid
            .iter()
            .filter_map(|p| Regex::new(p).ok().map(|re| (p.clone(), re)))
            .collect();
        return evaluate_shell_command(
            &inp.command,
            &base_cwd,
            &norm_home,
            config,
            &compiled_forbid,
            0,
        );
    }

    let raw_path = inp.file_path.trim();
    if raw_path.is_empty() {
        return PreToolResult::allow("allow_clean");
    }
    let norm_path = normalize_path(raw_path, &base_cwd, &norm_home);

    if let Some(res) = check_protected_paths(
        raw_path,
        &norm_path,
        &base_cwd,
        &config.requires.protected_paths,
    ) {
        return res;
    }

    if enforce_worktree_only(config) {
        if let Some(res) =
            check_worktree_only(raw_path, &norm_path, &config.requires.protected_branches)
        {
            return res;
        }
    }

    PreToolResult::allow("allow_clean")
}
