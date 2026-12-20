use clap::Parser;
use open_rattle::cli::{Cli, Commands, Mode};
use open_rattle::config::{init_rattle_toml, load_config, update_mode};
use open_rattle::ensures::{combine_ensures, load_contract, run_ensures_rules};
use open_rattle::hook::handle_hook;
use open_rattle::installers::{
    build_doctor_report, install_agent, render_doctor_report, resolve_agents, uninstall_agent,
};
use open_rattle::receipts::{compute_stats, render_stats_table};
use open_rattle::wrap::run_wrap;
use serde_json::json;
use std::io::Read;
use std::path::PathBuf;
use std::process::ExitCode;

fn current_dir_or_dot() -> PathBuf {
    std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

fn default_binary_path() -> String {
    std::env::current_exe()
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_else(|_| "open-rattle".to_string())
}

fn main() -> ExitCode {
    let cli = Cli::parse();

    match cli.command {
        Commands::Init { mode, force } => {
            let cwd = current_dir_or_dot();
            match init_rattle_toml(&cwd, mode, force) {
                Ok((path, stacks)) => {
                    let stack_info = if stacks.is_empty() {
                        "none detected".to_string()
                    } else {
                        stacks.join(", ")
                    };
                    println!(
                        "Created {} (mode: {}, detected stacks: {stack_info})",
                        path.display(),
                        mode
                    );
                    ExitCode::SUCCESS
                }
                Err(err) => {
                    eprintln!("Error: {err}");
                    ExitCode::from(1)
                }
            }
        }
        Commands::Install {
            agent,
            scope,
            binary,
        } => {
            let cwd = current_dir_or_dot();
            let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("/"));
            let bin = binary.unwrap_or_else(default_binary_path);
            let agents = match resolve_agents(&agent, &cwd, &home) {
                Ok(list) => list,
                Err(err) => {
                    eprintln!("Error: {err}");
                    return ExitCode::from(1);
                }
            };
            for target in agents {
                match install_agent(target, scope, &cwd, &home, &bin) {
                    Ok(action) => {
                        println!(
                            "[{}] {} ({}) -> {}",
                            action.status, action.agent, action.scope, action.path
                        );
                    }
                    Err(err) => {
                        eprintln!("Error installing {}: {err}", target);
                        return ExitCode::from(1);
                    }
                }
            }
            ExitCode::SUCCESS
        }
        Commands::Uninstall { agent, scope } => {
            let cwd = current_dir_or_dot();
            let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("/"));
            let agents = match resolve_agents(&agent, &cwd, &home) {
                Ok(list) => list,
                Err(err) => {
                    eprintln!("Error: {err}");
                    return ExitCode::from(1);
                }
            };
            for target in agents {
                match uninstall_agent(target, scope, &cwd, &home) {
                    Ok(action) => {
                        println!(
                            "[{}] {} ({}) -> {}",
                            action.status, action.agent, action.scope, action.path
                        );
                    }
                    Err(err) => {
                        eprintln!("Error uninstalling {}: {err}", target);
                        return ExitCode::from(1);
                    }
                }
            }
            ExitCode::SUCCESS
        }
        Commands::Doctor { json: as_json } => {
            let cwd = current_dir_or_dot();
            let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("/"));
            let report = build_doctor_report(&cwd, &home);
            if as_json {
                println!(
                    "{}",
                    serde_json::to_string_pretty(&report).unwrap_or_else(|_| "{}".to_string())
                );
            } else {
                print!("{}", render_doctor_report(&report));
            }
            ExitCode::SUCCESS
        }
        Commands::Mode { mode } => {
            let cwd = current_dir_or_dot();
            match mode {
                None => {
                    let loaded = load_config(&cwd);
                    println!("{}", loaded.config.mode);
                    ExitCode::SUCCESS
                }
                Some(new_mode) => match update_mode(&cwd, new_mode) {
                    Ok(path) => {
                        println!("Updated mode to `{new_mode}` in {}", path.display());
                        ExitCode::SUCCESS
                    }
                    Err(err) => {
                        eprintln!("Error: {err}");
                        ExitCode::from(1)
                    }
                },
            }
        }
        Commands::Check { json: as_json } => {
            let cwd = current_dir_or_dot();
            let loaded = load_config(&cwd);
            if loaded.config.mode == Mode::Off {
                if as_json {
                    println!("{}", json!({"passed": true, "mode": "off", "results": []}));
                } else {
                    println!("open-rattle mode is off; skipping ensures check.");
                }
                return ExitCode::SUCCESS;
            }
            let contract = load_contract(Some(&cwd), None);
            let rules = combine_ensures(&loaded.config, contract.as_ref());
            let outcomes = run_ensures_rules(
                &rules,
                Some(&cwd),
                loaded.config.circuit_breaker.total_ensures_budget_secs,
            );
            let all_passed = outcomes.iter().all(|o| o.passed);

            if as_json {
                let payload = json!({
                    "passed": all_passed,
                    "mode": loaded.config.mode.as_str(),
                    "config_source": loaded.source_path.map(|p| p.to_string_lossy().into_owned()),
                    "results": outcomes
                });
                println!(
                    "{}",
                    serde_json::to_string_pretty(&payload).unwrap_or_else(|_| "{}".to_string())
                );
            } else if rules.is_empty() {
                println!("No [[ensures]] rules configured. (pass)");
            } else {
                for o in &outcomes {
                    if o.passed {
                        println!("[PASS] {} ({}ms)", o.name, o.duration_ms);
                    } else {
                        println!(
                            "[FAIL] {} ({}ms) - {}",
                            o.name,
                            o.duration_ms,
                            o.error.as_deref().unwrap_or("failed")
                        );
                    }
                }
            }

            if all_passed {
                ExitCode::SUCCESS
            } else {
                ExitCode::from(1)
            }
        }
        Commands::Stats { json: as_json } => {
            let cwd = current_dir_or_dot();
            let summary = compute_stats(&cwd);
            if as_json {
                println!(
                    "{}",
                    serde_json::to_string_pretty(&summary).unwrap_or_else(|_| "{}".to_string())
                );
            } else {
                print!("{}", render_stats_table(&summary));
            }
            ExitCode::SUCCESS
        }
        Commands::Hook {
            agent,
            event,
            exit_on_deny,
        } => {
            let mut input = String::new();
            let _ = std::io::stdin().read_to_string(&mut input);
            let resp = handle_hook(agent, event, &input, exit_on_deny);
            if !resp.stdout.is_empty() {
                println!("{}", resp.stdout);
            }
            if !resp.stderr.is_empty() {
                eprint!("{}", resp.stderr);
            }
            ExitCode::from(resp.exit_code.clamp(0, 255) as u8)
        }
        Commands::Wrap { command } => {
            let code = run_wrap(&command);
            ExitCode::from(code.clamp(0, 255) as u8)
        }
    }
}
