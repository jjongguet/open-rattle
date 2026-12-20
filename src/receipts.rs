use crate::cli::Mode;
use crate::config::find_project_config;
use crate::ensures::state_base_dir;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashSet};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

static RECEIPT_SEQ: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Receipt {
    pub id: String,
    pub ts: u64,
    pub agent: String,
    pub event: String,
    pub decision: String,
    pub rule: String,
    pub latency_ms: f64,
    pub cwd: String,
    pub mode: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct StatsSummary {
    pub total: usize,
    pub allowed: usize,
    pub denied: usize,
    pub block_rate_pct: f64,
    pub avg_latency_ms: f64,
    pub p50_latency_ms: f64,
    pub p95_latency_ms: f64,
    pub by_agent: BTreeMap<String, usize>,
    pub by_event: BTreeMap<String, usize>,
    pub top_rules: Vec<(String, usize)>,
    pub sources: Vec<String>,
}

pub fn global_receipts_path() -> PathBuf {
    state_base_dir().join("receipts.jsonl")
}

pub fn project_receipts_path(cwd: &Path) -> Option<PathBuf> {
    if let Some(cfg) = find_project_config(cwd) {
        if let Some(root) = cfg.parent() {
            return Some(root.join(".rattle").join("receipts.jsonl"));
        }
    }
    let rattle_dir = cwd.join(".rattle");
    if rattle_dir.is_dir() {
        return Some(rattle_dir.join("receipts.jsonl"));
    }
    None
}

fn generate_receipt_id(agent: &str, event: &str, ts_nanos: u128) -> String {
    let seq = RECEIPT_SEQ.fetch_add(1, Ordering::Relaxed);
    let mut hasher = Sha256::new();
    hasher.update(format!("{ts_nanos}-{}-{seq}-{agent}-{event}", std::process::id()).as_bytes());
    let digest = hasher.finalize();
    let mut id = String::with_capacity(16);
    for b in &digest[..8] {
        id.push_str(&format!("{b:02x}"));
    }
    id
}

fn append_jsonl(path: &Path, line: &str) {
    if let Some(parent) = path.parent() {
        if fs::create_dir_all(parent).is_err() {
            return;
        }
    }
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(file, "{line}");
    }
}

pub fn record_receipt(
    agent: &str,
    event: &str,
    decision: &str,
    rule: &str,
    latency_ms: f64,
    cwd: &Path,
    mode: Mode,
) {
    let dur = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let receipt = Receipt {
        id: generate_receipt_id(agent, event, dur.as_nanos()),
        ts: dur.as_secs(),
        agent: agent.to_string(),
        event: event.to_string(),
        decision: decision.to_string(),
        rule: rule.to_string(),
        latency_ms: (latency_ms * 100.0).round() / 100.0,
        cwd: cwd.to_string_lossy().into_owned(),
        mode: mode.as_str().to_string(),
    };
    let Ok(line) = serde_json::to_string(&receipt) else {
        return;
    };

    append_jsonl(&global_receipts_path(), &line);
    if let Some(proj_path) = project_receipts_path(cwd) {
        if proj_path != global_receipts_path() {
            append_jsonl(&proj_path, &line);
        }
    }
}

fn percentile(sorted: &[f64], p: f64) -> f64 {
    if sorted.is_empty() {
        return 0.0;
    }
    let idx = ((sorted.len() as f64 - 1.0) * p).round() as usize;
    let clamped = idx.min(sorted.len() - 1);
    (sorted[clamped] * 100.0).round() / 100.0
}

pub fn compute_stats(cwd: &Path) -> StatsSummary {
    let mut paths: Vec<PathBuf> = Vec::new();
    if let Some(proj) = project_receipts_path(cwd) {
        if proj.is_file() {
            paths.push(proj);
        }
    }
    let global = global_receipts_path();
    if global.is_file() && !paths.contains(&global) {
        paths.push(global);
    }

    let mut seen: HashSet<String> = HashSet::new();
    let mut receipts: Vec<Receipt> = Vec::new();
    let mut sources: Vec<String> = Vec::new();

    for path in &paths {
        sources.push(path.to_string_lossy().into_owned());
        let Ok(content) = fs::read_to_string(path) else {
            continue;
        };
        for line in content.lines() {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            let Ok(r) = serde_json::from_str::<Receipt>(trimmed) else {
                continue;
            };
            if seen.insert(r.id.clone()) {
                receipts.push(r);
            }
        }
    }

    let total = receipts.len();
    let mut allowed = 0usize;
    let mut denied = 0usize;
    let mut latencies: Vec<f64> = Vec::with_capacity(total);
    let mut by_agent: BTreeMap<String, usize> = BTreeMap::new();
    let mut by_event: BTreeMap<String, usize> = BTreeMap::new();
    let mut rule_counts: BTreeMap<String, usize> = BTreeMap::new();

    for r in &receipts {
        if matches!(r.decision.as_str(), "deny" | "block") {
            denied += 1;
            *rule_counts.entry(r.rule.clone()).or_insert(0) += 1;
        } else {
            allowed += 1;
        }
        latencies.push(r.latency_ms);
        *by_agent.entry(r.agent.clone()).or_insert(0) += 1;
        *by_event.entry(r.event.clone()).or_insert(0) += 1;
    }

    latencies.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let avg_latency_ms = if total == 0 {
        0.0
    } else {
        ((latencies.iter().sum::<f64>() / total as f64) * 100.0).round() / 100.0
    };
    let block_rate_pct = if total == 0 {
        0.0
    } else {
        (((denied as f64 / total as f64) * 100.0) * 10.0).round() / 10.0
    };

    let mut top_rules: Vec<(String, usize)> = rule_counts.into_iter().collect();
    top_rules.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    top_rules.truncate(5);

    StatsSummary {
        total,
        allowed,
        denied,
        block_rate_pct,
        avg_latency_ms,
        p50_latency_ms: percentile(&latencies, 0.50),
        p95_latency_ms: percentile(&latencies, 0.95),
        by_agent,
        by_event,
        top_rules,
        sources,
    }
}

pub fn render_stats_table(summary: &StatsSummary) -> String {
    let mut out = String::new();
    out.push_str("open-rattle stats\n");
    out.push_str("────────────────\n");
    out.push_str(&format!(
        "Total evaluations : {}\n\
         Allowed           : {}\n\
         Blocked / Denied  : {} ({:.1}%)\n\
         Latency (ms)      : avg {:.2} | p50 {:.2} | p95 {:.2}\n",
        summary.total,
        summary.allowed,
        summary.denied,
        summary.block_rate_pct,
        summary.avg_latency_ms,
        summary.p50_latency_ms,
        summary.p95_latency_ms
    ));

    if !summary.by_agent.is_empty() {
        out.push_str("\nBy agent:\n");
        for (agent, count) in &summary.by_agent {
            out.push_str(&format!("  {agent:<12} {count}\n"));
        }
    }

    if !summary.by_event.is_empty() {
        out.push_str("\nBy event:\n");
        for (event, count) in &summary.by_event {
            out.push_str(&format!("  {event:<12} {count}\n"));
        }
    }

    if !summary.top_rules.is_empty() {
        out.push_str("\nTop blocking rules:\n");
        for (rule, count) in &summary.top_rules {
            out.push_str(&format!("  {rule:<28} {count}\n"));
        }
    }

    if !summary.sources.is_empty() {
        out.push_str("\nLedgers:\n");
        for src in &summary.sources {
            out.push_str(&format!("  {src}\n"));
        }
    } else {
        out.push_str("\nNo receipt ledgers found yet.\n");
    }

    out
}
