use clap::{Parser, Subcommand, ValueEnum};
use serde::{Deserialize, Serialize};
use std::fmt;

#[derive(Debug, Parser)]
#[command(
    name = "open-rattle",
    version,
    about = "Drop-in deterministic requires/ensures contract gate for AI coding agents"
)]
pub struct Cli {
    #[command(subcommand)]
    pub command: Commands,
}

#[derive(Debug, Subcommand)]
pub enum Commands {
    /// Detect project stack and generate rattle.toml
    Init {
        /// Enforcement mode written to rattle.toml
        #[arg(long, value_enum, default_value = "standard")]
        mode: Mode,
        /// Overwrite existing rattle.toml
        #[arg(long)]
        force: bool,
    },
    /// Install open-rattle hooks for one or more AI coding agents
    Install {
        /// Comma-separated agent names, 'auto', or 'all'
        #[arg(long, default_value = "auto")]
        agent: String,
        /// Installation scope
        #[arg(long, value_enum, default_value = "project")]
        scope: Scope,
        /// Explicit path to open-rattle binary (defaults to current executable)
        #[arg(long)]
        binary: Option<String>,
    },
    /// Remove only open-rattle hook entries while preserving user configuration
    Uninstall {
        /// Comma-separated agent names or 'all'
        #[arg(long, default_value = "all")]
        agent: String,
        /// Installation scope
        #[arg(long, value_enum, default_value = "project")]
        scope: Scope,
    },
    /// Diagnose binary, config, bypass flags, hooks, and receipt ledgers
    Doctor {
        /// Output machine-readable JSON
        #[arg(long)]
        json: bool,
    },
    /// Show or update the enforcement mode (lite, standard, strict, off)
    Mode {
        /// New mode to persist (omit to print current effective mode)
        #[arg(value_enum)]
        mode: Option<Mode>,
    },
    /// Execute [[ensures]] rules from rattle.toml and .rattle/contract.json
    Check {
        /// Output machine-readable JSON
        #[arg(long)]
        json: bool,
    },
    /// Display scoreboard metrics from local and global receipt ledgers
    Stats {
        /// Output machine-readable JSON
        #[arg(long)]
        json: bool,
    },
    /// Run as a lifecycle hook adapter reading JSON from stdin
    Hook {
        /// Target coding agent protocol
        #[arg(value_enum)]
        agent: AgentKind,
        /// Lifecycle event
        #[arg(value_enum)]
        event: HookEvent,
        /// Exit with status code 2 when denying/blocking (useful for generic bridges)
        #[arg(long)]
        exit_on_deny: bool,
    },
    /// Wrap any CLI agent or shell command with requires/ensures gates
    Wrap {
        /// Command and arguments after `--`
        #[arg(last = true, required = true)]
        command: Vec<String>,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ValueEnum, Default)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Lite,
    #[default]
    Standard,
    Strict,
    Off,
}

impl Mode {
    pub fn as_str(&self) -> &'static str {
        match self {
            Mode::Lite => "lite",
            Mode::Standard => "standard",
            Mode::Strict => "strict",
            Mode::Off => "off",
        }
    }
}

impl fmt::Display for Mode {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ValueEnum)]
#[serde(rename_all = "lowercase")]
pub enum Scope {
    Project,
    Global,
}

impl Scope {
    pub fn as_str(&self) -> &'static str {
        match self {
            Scope::Project => "project",
            Scope::Global => "global",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, ValueEnum)]
#[serde(rename_all = "lowercase")]
pub enum AgentKind {
    Claude,
    Codex,
    Agy,
    Opencode,
    Omo,
    Cursor,
    Gemini,
    Gjc,
    Universal,
}

impl AgentKind {
    pub const ALL: [AgentKind; 9] = [
        AgentKind::Claude,
        AgentKind::Codex,
        AgentKind::Agy,
        AgentKind::Opencode,
        AgentKind::Omo,
        AgentKind::Cursor,
        AgentKind::Gemini,
        AgentKind::Gjc,
        AgentKind::Universal,
    ];

    pub fn as_str(&self) -> &'static str {
        match self {
            AgentKind::Claude => "claude",
            AgentKind::Codex => "codex",
            AgentKind::Agy => "agy",
            AgentKind::Opencode => "opencode",
            AgentKind::Omo => "omo",
            AgentKind::Cursor => "cursor",
            AgentKind::Gemini => "gemini",
            AgentKind::Gjc => "gjc",
            AgentKind::Universal => "universal",
        }
    }

    pub fn parse_name(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "claude" | "claude-code" | "claudecode" => Some(AgentKind::Claude),
            "codex" => Some(AgentKind::Codex),
            "agy" | "antigravity" => Some(AgentKind::Agy),
            "opencode" => Some(AgentKind::Opencode),
            "omo" | "oh-my-opencode" | "oh-my-openagent" => Some(AgentKind::Omo),
            "cursor" => Some(AgentKind::Cursor),
            "gemini" | "gemini-cli" => Some(AgentKind::Gemini),
            "gjc" | "gajae" | "gajaecode" => Some(AgentKind::Gjc),
            "universal" => Some(AgentKind::Universal),
            _ => None,
        }
    }
}

impl fmt::Display for AgentKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ValueEnum)]
#[serde(rename_all = "kebab-case")]
pub enum HookEvent {
    PreTool,
    Stop,
}

impl HookEvent {
    pub fn as_str(&self) -> &'static str {
        match self {
            HookEvent::PreTool => "pre-tool",
            HookEvent::Stop => "stop",
        }
    }
}

impl fmt::Display for HookEvent {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}
