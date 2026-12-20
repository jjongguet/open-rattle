use crate::cli::Mode;
use crate::config::load_config;
use crate::ensures::{combine_ensures, load_contract, run_ensures_rules};
use crate::receipts::record_receipt;
use crate::requires::{evaluate_pretool, PreToolInput};
use std::process::{Command, Stdio};
use std::time::Instant;

fn shell_quote(arg: &str) -> String {
    if arg.is_empty() {
        return "''".to_string();
    }
    if arg
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.' | '/' | ':' | '=' | '+'))
    {
        return arg.to_string();
    }
    format!("'{}'", arg.replace('\'', "'\\''"))
}

pub fn run_wrap(command_args: &[String]) -> i32 {
    let start = Instant::now();
    if command_args.is_empty() {
        eprintln!("[open-rattle] wrap requires a command after `--`");
        return 2;
    }

    let cwd = std::env::current_dir().unwrap_or_else(|_| std::path::PathBuf::from("."));
    let loaded = load_config(&cwd);
    let joined_cmd = command_args
        .iter()
        .map(|a| shell_quote(a))
        .collect::<Vec<_>>()
        .join(" ");

    let pre = evaluate_pretool(
        &PreToolInput {
            tool_name: "bash".to_string(),
            command: joined_cmd,
            file_path: String::new(),
            cwd: cwd.to_string_lossy().into_owned(),
            home_dir: None,
        },
        &loaded.config,
    );

    if pre.is_deny() {
        record_receipt(
            "wrap",
            "pre-tool",
            "deny",
            &pre.rule,
            start.elapsed().as_secs_f64() * 1000.0,
            &cwd,
            loaded.config.mode,
        );
        eprintln!("{}", pre.reason);
        return 2;
    }

    let status = match Command::new(&command_args[0])
        .args(&command_args[1..])
        .stdin(Stdio::inherit())
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit())
        .status()
    {
        Ok(st) => st,
        Err(e) => {
            eprintln!("[open-rattle] failed to execute `{}`: {e}", command_args[0]);
            return 127;
        }
    };

    let child_code = status.code().unwrap_or(1);
    if child_code != 0 {
        record_receipt(
            "wrap",
            "stop",
            "allow",
            "child_nonzero",
            start.elapsed().as_secs_f64() * 1000.0,
            &cwd,
            loaded.config.mode,
        );
        return child_code;
    }

    if loaded.config.mode != Mode::Off {
        let contract = load_contract(Some(&cwd), None);
        let contract_blocked = contract
            .as_ref()
            .and_then(|c| c.get("status").and_then(|v| v.as_str()))
            .map(|s| s.trim().eq_ignore_ascii_case("blocked"))
            .unwrap_or(false);

        if !contract_blocked {
            let rules = combine_ensures(&loaded.config, contract.as_ref());
            if !rules.is_empty() {
                let outcomes = run_ensures_rules(
                    &rules,
                    Some(&cwd),
                    loaded.config.circuit_breaker.total_ensures_budget_secs,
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
                    record_receipt(
                        "wrap",
                        "stop",
                        "block",
                        "block_rattle_ensures",
                        start.elapsed().as_secs_f64() * 1000.0,
                        &cwd,
                        loaded.config.mode,
                    );
                    eprintln!(
                        "[open-rattle] Ensures verification failed: {}",
                        failures.join("; ")
                    );
                    return 1;
                }
            }
        }
    }

    record_receipt(
        "wrap",
        "stop",
        "allow",
        "allow_clean",
        start.elapsed().as_secs_f64() * 1000.0,
        &cwd,
        loaded.config.mode,
    );
    0
}
