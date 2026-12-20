#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const {
  RUNTIME_MODES,
  normalizeMode,
  getConfigPath,
  getStateDir,
  getDefaultMode,
  writeDefaultMode,
} = require('../hooks/rattle-config');
const { findActiveContractFiles } = require('../hooks/rattle-instructions');
const {
  loadRattleToml,
  loadContract,
  combineEnsures,
  runEnsuresRules,
} = require('../hooks/rattle-ensures');

const { runSelftest, formatSelftestTable } = require('../hooks/rattle-selftest');

const VERSION = require('../package.json').version;

function printHelp() {
  process.stdout.write(
    [
      `open-rattle v${VERSION} — contract-first engineering mode`,
      '',
      'Usage:',
      '  open-rattle init [--mode lite|full|strict] [--force]',
      '  open-rattle check [--json]',
      '  open-rattle mode [lite|full|strict|off]',
      '  open-rattle selftest [--json]',
      '  open-rattle cursor install|uninstall [--project]',
      '  open-rattle doctor [--json]',
      '  open-rattle --version | -v',
      '  open-rattle --help | -h',
      '',
    ].join('\n')
  );
}

function detectTestCommands(cwd) {
  const ensures = [];

  if (fs.existsSync(path.join(cwd, 'Cargo.toml'))) {
    ensures.push({ name: 'cargo-test', cmd: 'cargo test', expect_exit: 0, timeout_secs: 15 });
  }

  const pkgPath = path.join(cwd, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const raw = fs.readFileSync(pkgPath, 'utf8');
      const pkg = JSON.parse(raw.startsWith('\uFEFF') ? raw.slice(1) : raw);
      const testScript = pkg && pkg.scripts && typeof pkg.scripts.test === 'string' ? pkg.scripts.test.trim() : '';
      const isPlaceholder = !testScript || /no test specified/i.test(testScript);
      if (!isPlaceholder) {
        ensures.push({ name: 'npm-test', cmd: 'npm test', expect_exit: 0, timeout_secs: 15 });
      }
    } catch {
      // ignore unreadable package.json
    }
  }

  if (fs.existsSync(path.join(cwd, 'pyproject.toml')) || fs.existsSync(path.join(cwd, 'pytest.ini'))) {
    ensures.push({ name: 'pytest', cmd: 'pytest', expect_exit: 0, timeout_secs: 15 });
  }

  if (fs.existsSync(path.join(cwd, 'go.mod'))) {
    ensures.push({ name: 'go-test', cmd: 'go test ./...', expect_exit: 0, timeout_secs: 15 });
  }

  return ensures;
}

function escapeTomlString(str) {
  return String(str).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function cmdInit(args) {
  let mode = 'full';
  let force = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--force') {
      force = true;
    } else if (arg === '--mode') {
      const next = args[i + 1];
      if (!next) {
        process.stderr.write('Error: --mode requires one of: lite, full, strict\n');
        process.exit(1);
      }
      const norm = normalizeMode(next);
      if (!norm || norm === 'off') {
        process.stderr.write(`Error: invalid --mode "${next}". Expected: lite, full, strict\n`);
        process.exit(1);
      }
      mode = norm;
      i += 1;
    } else if (arg.startsWith('--mode=')) {
      const val = arg.slice('--mode='.length);
      const norm = normalizeMode(val);
      if (!norm || norm === 'off') {
        process.stderr.write(`Error: invalid --mode "${val}". Expected: lite, full, strict\n`);
        process.exit(1);
      }
      mode = norm;
    } else {
      process.stderr.write(`Error: unknown option "${arg}"\n`);
      process.exit(1);
    }
  }

  const cwd = process.cwd();
  const target = path.join(cwd, 'rattle.toml');
  if (fs.existsSync(target) && !force) {
    process.stderr.write(`Error: ${target} already exists (use --force to overwrite)\n`);
    process.exit(1);
  }

  const ensures = detectTestCommands(cwd);
  const lines = [
    `mode = "${mode}" # lite | full | strict | off`,
    '',
    '[circuit_breaker]',
    'max_consecutive_blocks = 3',
    'total_ensures_budget_secs = 20',
  ];

  if (ensures.length > 0) {
    for (const rule of ensures) {
      lines.push(
        '',
        '[[ensures]]',
        `name = "${escapeTomlString(rule.name)}"`,
        `cmd = "${escapeTomlString(rule.cmd)}"`,
        `expect_exit = ${rule.expect_exit}`,
        `timeout_secs = ${rule.timeout_secs}`
      );
    }
  } else {
    lines.push(
      '',
      '# Add one or more [[ensures]] commands to verify before finishing:',
      '# [[ensures]]',
      '# name = "tests"',
      '# cmd = "npm test"',
      '# expect_exit = 0',
      '# timeout_secs = 15'
    );
  }

  fs.writeFileSync(target, `${lines.join('\n')}\n`, 'utf8');
  process.stdout.write(`Created ${target} (mode: ${mode}, ensures: ${ensures.length})\n`);
}

function cmdCheck(args) {
  const jsonOut = args.includes('--json');
  const cwd = process.cwd();
  const tomlInfo = loadRattleToml(cwd);
  const contractInfo = loadContract(cwd);

  const contract = contractInfo ? contractInfo.contract : null;
  const status = contract && typeof contract.status === 'string' ? contract.status.trim().toLowerCase() : '';
  const unmetChecks =
    status === 'open' && contract && contract.checks && typeof contract.checks === 'object'
      ? Object.entries(contract.checks)
          .filter(([, v]) => v !== true)
          .map(([k]) => k)
      : [];

  const rules = combineEnsures(tomlInfo ? tomlInfo.config : null, contract);
  const execRoot = (contractInfo && contractInfo.root) || (tomlInfo && tomlInfo.root) || cwd;
  const budgetSecs =
    (tomlInfo && tomlInfo.config && tomlInfo.config.circuit_breaker.total_ensures_budget_secs) || 20;

  const run = rules.length > 0 ? runEnsuresRules(rules, execRoot, budgetSecs) : { ok: true, passed: 0, failed: 0, results: [], elapsedMs: 0 };
  const ok = run.ok && status !== 'open';

  if (jsonOut) {
    process.stdout.write(
      `${JSON.stringify(
        {
          ok,
          toml_file: tomlInfo ? tomlInfo.path : null,
          contract_file: contractInfo ? contractInfo.path : null,
          contract_status: status || null,
          unmet_checks: unmetChecks,
          passed: run.passed,
          failed: run.failed,
          elapsed_ms: run.elapsedMs,
          results: run.results,
        },
        null,
        2
      )}\n`
    );
  } else {
    if (!tomlInfo && !contractInfo) {
      process.stdout.write('open-rattle check: no rattle.toml or .rattle/contract.json found.\n');
    }
    if (status === 'open') {
      const detail = unmetChecks.length > 0 ? `: unmet checks [${unmetChecks.join(', ')}]` : '';
      process.stdout.write(`FAIL contract.json status is "open"${detail}\n`);
    }
    for (const r of run.results) {
      if (r.ok) {
        process.stdout.write(`PASS ${r.name} (${r.cmd})\n`);
      } else {
        process.stdout.write(`FAIL ${r.name} (${r.cmd}): ${r.error}\n`);
      }
    }
    process.stdout.write(
      `Summary: ${ok ? 'PASS' : 'FAIL'} (${run.passed} passed, ${run.failed} failed${status === 'open' ? ', contract open' : ''})\n`
    );
  }

  process.exit(ok ? 0 : 1);
}

function updateTomlMode(tomlPath, mode) {
  const raw = fs.readFileSync(tomlPath, 'utf8');
  const clean = raw.startsWith('\uFEFF') ? raw.slice(1) : raw;
  const lines = clean.split(/\r?\n/);
  let replaced = false;
  let inSection = false;

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('[')) {
      inSection = true;
    }
    if (!inSection && /^mode\s*=/.test(trimmed)) {
      lines[i] = `mode = "${mode}"`;
      replaced = true;
      break;
    }
  }

  if (!replaced) {
    lines.unshift(`mode = "${mode}"`);
  }

  fs.writeFileSync(tomlPath, lines.join('\n'), 'utf8');
}

function cmdMode(args) {
  const cwd = process.cwd();
  const localToml = path.join(cwd, 'rattle.toml');
  const hasLocalToml = fs.existsSync(localToml);

  if (args.length === 0) {
    if (hasLocalToml) {
      const info = loadRattleToml(cwd);
      const localMode = info && info.config ? info.config.mode : null;
      if (localMode) {
        process.stdout.write(`${localMode} (from ${localToml})\n`);
        return;
      }
    }
    process.stdout.write(`${getDefaultMode()} (from global config/default)\n`);
    return;
  }

  const norm = normalizeMode(args[0]);
  if (!norm) {
    process.stderr.write(`Error: invalid mode "${args[0]}". Expected: ${RUNTIME_MODES.join(', ')}\n`);
    process.exit(1);
  }

  if (hasLocalToml) {
    updateTomlMode(localToml, norm);
    process.stdout.write(`Updated ${localToml} mode to "${norm}"\n`);
    return;
  }

  try {
    writeDefaultMode(norm);
    process.stdout.write(`Updated global default mode to "${norm}" (${getConfigPath()})\n`);
  } catch (err) {
    process.stderr.write(`Error: ${err ? err.message : 'failed to update default mode'}\n`);
    process.exit(1);
  }
}

function cmdSelftest(args) {
  const jsonOut = args.includes('--json');
  const report = runSelftest();
  if (jsonOut) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(`${formatSelftestTable(report)}\n`);
  }
  process.exit(report.passed ? 0 : 1);
}

function cmdCursor(args) {
  const scriptPath = path.resolve(__dirname, '..', 'scripts', 'cursor-hooks.js');
  if (!fs.existsSync(scriptPath)) {
    process.stderr.write(`Error: ${scriptPath} not found.\n`);
    process.exit(1);
  }
  const proc = spawnSync(process.execPath, [scriptPath, ...args], { stdio: 'inherit' });
  process.exit(typeof proc.status === 'number' ? proc.status : 1);
}

function cmdDoctor(args) {
  const jsonOut = args.includes('--json');
  const cwd = process.cwd();
  const files = findActiveContractFiles(cwd);
  const tomlInfo = loadRattleToml(cwd);
  const effectiveMode =
    (tomlInfo && tomlInfo.config && tomlInfo.config.mode) || getDefaultMode();

  const report = {
    version: VERSION,
    node: process.version,
    config: getConfigPath(),
    mode: effectiveMode,
    bypass_active: process.env.OPEN_RATTLE_BYPASS === '1',
    guard_enabled: process.env.OPEN_RATTLE_GUARD !== '0',
    ensures_enabled: process.env.OPEN_RATTLE_ENSURES !== '0',
    contract_file: files.contractPath,
    toml_file: files.tomlPath,
    state_dir: getStateDir(),
  };

  if (jsonOut) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }

  process.stdout.write(
    [
      `open-rattle v${report.version}`,
      `node:            ${report.node}`,
      `config:          ${report.config}`,
      `mode:            ${report.mode}`,
      `bypass_active:   ${report.bypass_active}`,
      `guard_enabled:   ${report.guard_enabled}`,
      `ensures_enabled: ${report.ensures_enabled}`,
      `contract_file:   ${report.contract_file || 'none'}`,
      `toml_file:       ${report.toml_file || 'none'}`,
      `state_dir:       ${report.state_dir}`,
      '',
    ].join('\n')
  );
}

function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h' || argv[0] === 'help') {
    printHelp();
    return;
  }
  if (argv[0] === '--version' || argv[0] === '-v') {
    process.stdout.write(`${VERSION}\n`);
    return;
  }

  const [cmd, ...rest] = argv;
  switch (cmd) {
    case 'init':
      cmdInit(rest);
      break;
    case 'check':
      cmdCheck(rest);
      break;
    case 'mode':
      cmdMode(rest);
      break;
    case 'selftest':
      cmdSelftest(rest);
      break;
    case 'cursor':
      cmdCursor(rest);
      break;
    case 'doctor':
      cmdDoctor(rest);
      break;
    default:
      process.stderr.write(`Error: unknown command "${cmd}"\n\n`);
      printHelp();
      process.exit(1);
  }
}

main();
