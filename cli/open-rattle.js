#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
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
  getImmutableConfig,
  runContractCheck,
} = require('../hooks/rattle-ensures');
const {
  isTestCommand,
  parseTestRunnerOutput,
  loadBaseline,
  saveBaseline,
  clearBaseline,
  checkImmutablePaths,
} = require('../hooks/rattle-test-truth');
const { evaluateDiffText, auditFileContent } = require('../hooks/rattle-contract-guard');
const { runSelftest, formatSelftestTable } = require('../hooks/rattle-selftest');
const { probeAgents, formatDetectedAgents } = require('../scripts/probe-agents');
const { installAgent, formatInstallResult } = require('../scripts/install-agent');

const VERSION = require('../package.json').version;
const MAX_AUDIT_FILE_BYTES = 5 * 1024 * 1024;
const SKIP_DIRS = new Set(['.git', 'node_modules', '.cache', '.venv', 'dist', 'build']);

function printHelp() {
  process.stdout.write(
    [
      `open-rattle v${VERSION} — contract-first engineering mode`,
      '',
      'Usage:',
      '  open-rattle init [--mode lite|full|strict] [--force]',
      '  open-rattle contract init [--issue ID] [--force]',
      '  open-rattle check [--json]',
      '  open-rattle baseline [--record | --show | --clear] [--allow-skipped] [--json]',
      '  open-rattle audit [--staged | --diff <ref> | <paths...>] [--strict] [--json]',
      '  open-rattle mode [lite|full|strict|off]',
      '  open-rattle selftest [--json]',
      '  open-rattle detect [--json]',
      '  open-rattle install [agent|auto|all] [--all] [--project] [--dry-run] [--force] [--json]',
      '  open-rattle uninstall',
      '  open-rattle cursor install|uninstall [--project]',
      '  open-rattle gemini install|uninstall [--project]',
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
    ensures.push({ name: 'go-test', cmd: 'go test -v ./...', expect_exit: 0, timeout_secs: 15 });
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

function cmdContract(args) {
  const sub = args[0];
  if (sub !== 'init') {
    process.stderr.write('Usage: open-rattle contract init [--issue ID] [--force]\n');
    process.exit(1);
  }

  let issue = 'TASK-1';
  let force = false;

  for (let i = 1; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--force') {
      force = true;
    } else if (arg === '--issue') {
      const next = args[i + 1];
      if (!next || !next.trim()) {
        process.stderr.write('Error: --issue requires a non-empty identifier\n');
        process.exit(1);
      }
      issue = next.trim();
      i += 1;
    } else if (arg.startsWith('--issue=')) {
      const val = arg.slice('--issue='.length).trim();
      if (!val) {
        process.stderr.write('Error: --issue requires a non-empty identifier\n');
        process.exit(1);
      }
      issue = val;
    } else {
      process.stderr.write(`Error: unknown option "${arg}"\n`);
      process.exit(1);
    }
  }

  const cwd = process.cwd();
  const dir = path.join(cwd, '.rattle');
  const target = path.join(dir, 'contract.json');

  if (fs.existsSync(target) && !force) {
    process.stderr.write(`Error: ${target} already exists (use --force to overwrite)\n`);
    process.exit(1);
  }

  const ensures = detectTestCommands(cwd);
  const contract = {
    issue,
    status: 'open',
    requires: [],
    ensures,
    invariants: [],
    axioms: [],
    open_goals: [],
    checks: {
      contract_reviewed: false,
      tests_pass: false,
    },
  };

  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(contract, null, 2)}\n`, 'utf8');
  process.stdout.write(`Created ${target} (issue: ${issue}, ensures: ${ensures.length})\n`);
}

function cmdCheck(args) {
  const jsonOut = args.includes('--json');
  const cwd = process.cwd();
  const report = runContractCheck(cwd);
  const openGoals = Array.isArray(report.open_goals) ? report.open_goals : [];
  const immutableViolations = Array.isArray(report.immutable_violations)
    ? report.immutable_violations
    : [];

  if (jsonOut) {
    process.stdout.write(
      `${JSON.stringify(
        {
          ok: report.ok,
          hasContract: report.hasContract,
          toml_file: report.toml_file,
          contract_file: report.contract_file,
          contract_status: report.contract_status,
          unmet_checks: report.unmet_checks,
          open_goals: openGoals,
          immutable_violations: immutableViolations,
          passed: report.passed,
          failed: report.failed,
          elapsed_ms: report.elapsed_ms,
          results: report.results,
        },
        null,
        2
      )}\n`
    );
  } else {
    if (!report.hasContract) {
      process.stdout.write('open-rattle check: no rattle.toml or .rattle/contract.json found.\n');
    }
    if (report.contract_status === 'open') {
      const detail =
        Array.isArray(report.unmet_checks) && report.unmet_checks.length > 0
          ? `: unmet checks [${report.unmet_checks.join(', ')}]`
          : '';
      process.stdout.write(`FAIL contract.json status is "open"${detail}\n`);
    } else if (
      (report.contract_status === 'done' || report.contract_status === 'closed') &&
      Array.isArray(report.unmet_checks) &&
      report.unmet_checks.length > 0
    ) {
      process.stdout.write(
        `FAIL contract.json status is "${report.contract_status}" with unmet checks [${report.unmet_checks.join(', ')}]\n`
      );
    }
    if (openGoals.length > 0) {
      for (const goal of openGoals) {
        const label = typeof goal === 'string' ? goal : JSON.stringify(goal);
        process.stdout.write(`FAIL open goal: ${label}\n`);
      }
    }
    if (immutableViolations.length > 0) {
      for (const v of immutableViolations) {
        process.stdout.write(`FAIL immutable path: ${v.reason}\n`);
      }
    }
    for (const r of report.results || []) {
      if (r.ok) {
        process.stdout.write(`PASS ${r.name} (${r.cmd})\n`);
      } else {
        process.stdout.write(`FAIL ${r.name} (${r.cmd}): ${r.error}\n`);
      }
    }
    const extras = [];
    if (report.contract_status === 'open') {
      extras.push('contract open');
    } else if (
      (report.contract_status === 'done' || report.contract_status === 'closed') &&
      Array.isArray(report.unmet_checks) &&
      report.unmet_checks.length > 0
    ) {
      extras.push(`${report.unmet_checks.length} unmet check${report.unmet_checks.length === 1 ? '' : 's'}`);
    }
    if (openGoals.length > 0) {
      extras.push(`${openGoals.length} open goal${openGoals.length === 1 ? '' : 's'}`);
    }
    if (immutableViolations.length > 0) {
      extras.push(
        `${immutableViolations.length} immutable violation${immutableViolations.length === 1 ? '' : 's'}`
      );
    }
    const extraStr = extras.length > 0 ? `, ${extras.join(', ')}` : '';
    process.stdout.write(
      `Summary: ${report.ok ? 'PASS' : 'FAIL'} (${report.passed} passed, ${report.failed} failed${extraStr})\n`
    );
  }

  process.exit(report.ok ? 0 : 1);
}

function cmdBaseline(args) {
  let action = null;
  let allowSkipped = false;
  let jsonOut = false;

  for (const arg of args) {
    if (arg === '--record' || arg === '--show' || arg === '--clear') {
      if (action && action !== arg.slice(2)) {
        process.stderr.write('Error: choose only one of --record, --show, or --clear\n');
        process.exit(1);
      }
      action = arg.slice(2);
    } else if (arg === '--allow-skipped') {
      allowSkipped = true;
    } else if (arg === '--json') {
      jsonOut = true;
    } else {
      process.stderr.write(`Error: unknown option "${arg}"\n`);
      process.exit(1);
    }
  }

  const op = action || 'show';
  const cwd = process.cwd();
  const tomlInfo = loadRattleToml(cwd);
  const contractInfo = loadContract(cwd);
  const root = (contractInfo && contractInfo.root) || (tomlInfo && tomlInfo.root) || cwd;

  if (op === 'show') {
    const baseline = loadBaseline(root);
    if (jsonOut) {
      process.stdout.write(`${JSON.stringify(baseline, null, 2)}\n`);
    } else if (!baseline) {
      process.stdout.write('open-rattle baseline: no .rattle/baseline.json found.\n');
    } else {
      process.stdout.write(`Baseline recorded at ${baseline.recorded_at || 'unknown'}\n`);
      for (const r of Array.isArray(baseline.rules) ? baseline.rules : []) {
        process.stdout.write(
          `- ${r.name} (${r.runner}): executed=${r.executed} passed=${r.passed} failed=${r.failed} skipped=${r.skipped} todo=${r.todo}\n`
        );
      }
    }
    process.exit(baseline ? 0 : 1);
  }

  if (op === 'clear') {
    let removed = false;
    try {
      removed = clearBaseline(root);
    } catch (err) {
      process.stderr.write(`Error: ${err ? err.message : 'failed to clear baseline'}\n`);
      process.exit(1);
    }
    if (jsonOut) {
      process.stdout.write(`${JSON.stringify({ cleared: removed }, null, 2)}\n`);
    } else {
      process.stdout.write(removed ? 'Cleared .rattle/baseline.json\n' : 'No .rattle/baseline.json to clear.\n');
    }
    return;
  }

  // --record
  const rules = combineEnsures(tomlInfo ? tomlInfo.config : null, contractInfo ? contractInfo.contract : null);
  if (rules.length === 0) {
    process.stderr.write('Error: no [[ensures]] commands found in rattle.toml or .rattle/contract.json\n');
    process.exit(1);
  }

  const testRules = rules.filter((r) => isTestCommand(r.cmd));
  const toRun = testRules.length > 0 ? testRules : rules;
  const recorded = [];
  const errors = [];

  for (let i = 0; i < toRun.length; i += 1) {
    const rule = toRun[i];
    const name = typeof rule.name === 'string' && rule.name.trim() ? rule.name.trim() : `ensures-${i + 1}`;
    const cmd = String(rule.cmd);
    const ruleCwd = typeof rule.cwd === 'string' && rule.cwd.trim() ? path.resolve(root, rule.cwd) : root;
    const expectExit = typeof rule.expect_exit === 'number' ? rule.expect_exit : 0;
    const timeoutMs =
      typeof rule.timeout_secs === 'number' && rule.timeout_secs > 0
        ? Math.max(1000, Math.round(rule.timeout_secs * 1000))
        : 60000;

    const proc = spawnSync(cmd, {
      shell: true,
      cwd: ruleCwd,
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    if (proc.error) {
      errors.push(`${name}: ${proc.error.message}`);
      continue;
    }
    if (proc.status !== expectExit) {
      errors.push(`${name}: exit ${proc.status} (expected ${expectExit})`);
      continue;
    }

    const combined = `${proc.stdout || ''}\n${proc.stderr || ''}`;
    const parsed = parseTestRunnerOutput(combined);
    if (!parsed) {
      if (testRules.length > 0) {
        errors.push(`${name}: no recognized test runner summary found`);
      }
      continue;
    }

    if (parsed.failed > 0) {
      errors.push(`${name}: failed ${parsed.failed} test(s) despite exit 0`);
      continue;
    }
    if (!allowSkipped && (parsed.skipped > 0 || parsed.todo > 0)) {
      errors.push(
        `${name}: skipped=${parsed.skipped} todo=${parsed.todo} (use --allow-skipped to override)`
      );
      continue;
    }

    recorded.push({
      name,
      cmd,
      runner: parsed.runner,
      executed: parsed.executed,
      passed: parsed.passed,
      failed: parsed.failed,
      skipped: parsed.skipped,
      todo: parsed.todo,
    });
  }

  if (errors.length > 0 || recorded.length === 0) {
    const outErr = errors.length > 0 ? errors : ['no recognized test runner summaries produced'];
    if (jsonOut) {
      process.stdout.write(`${JSON.stringify({ ok: false, errors: outErr, recorded }, null, 2)}\n`);
    } else {
      for (const e of outErr) process.stderr.write(`Error: ${e}\n`);
    }
    process.exit(1);
  }

  const payload = {
    version: 1,
    recorded_at: new Date().toISOString(),
    rules: recorded,
  };
  let savedPath;
  try {
    savedPath = saveBaseline(root, payload);
  } catch (err) {
    process.stderr.write(`Error: ${err ? err.message : 'failed to save baseline'}\n`);
    process.exit(1);
  }

  if (jsonOut) {
    process.stdout.write(`${JSON.stringify({ ok: true, path: savedPath, ...payload }, null, 2)}\n`);
  } else {
    process.stdout.write(`Recorded ${recorded.length} test baseline(s) to ${savedPath}\n`);
    for (const r of recorded) {
      process.stdout.write(
        `- ${r.name} (${r.runner}): executed=${r.executed} passed=${r.passed} skipped=${r.skipped} todo=${r.todo}\n`
      );
    }
  }
}

function runGit(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function collectAuditFiles(targetPath, out) {
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    out.push(targetPath);
    return;
  }
  if (!stat.isDirectory()) {
    return;
  }
  const entries = fs.readdirSync(targetPath, { withFileTypes: true });
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) {
      continue;
    }
    const fullPath = path.join(targetPath, entry.name);
    if (entry.isDirectory()) {
      collectAuditFiles(fullPath, out);
    } else if (entry.isFile()) {
      out.push(fullPath);
    }
  }
}

function cmdAudit(args) {
  let staged = false;
  let diffRef = null;
  let strict = false;
  let jsonOut = false;
  let stopFlags = false;
  const targetPaths = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (!stopFlags && arg === '--') {
      stopFlags = true;
    } else if (!stopFlags && arg === '--staged') {
      staged = true;
    } else if (!stopFlags && arg === '--strict') {
      strict = true;
    } else if (!stopFlags && arg === '--json') {
      jsonOut = true;
    } else if (!stopFlags && arg === '--diff') {
      const next = args[i + 1];
      if (!next) {
        process.stderr.write('Error: --diff requires a git ref\n');
        process.exit(1);
      }
      diffRef = next;
      i += 1;
    } else if (!stopFlags && arg.startsWith('--diff=')) {
      const val = arg.slice('--diff='.length);
      if (!val) {
        process.stderr.write('Error: --diff requires a git ref\n');
        process.exit(1);
      }
      diffRef = val;
    } else if (!stopFlags && arg.startsWith('-')) {
      process.stderr.write(`Error: unknown option "${arg}"\n`);
      process.exit(1);
    } else {
      targetPaths.push(arg);
    }
  }

  const modeCount = (staged ? 1 : 0) + (diffRef !== null ? 1 : 0) + (targetPaths.length > 0 ? 1 : 0);
  if (modeCount > 1) {
    process.stderr.write('Error: choose only one of --staged, --diff <ref>, or <paths...>\n');
    process.exit(1);
  }

  const cwd = process.cwd();
  const auditMode = 'strict';
  let source = '';
  let action = 'allow';
  let findings = [];
  let filesChecked = 0;
  let reason = '';

  if (targetPaths.length > 0) {
    const files = [];
    for (const rawPath of targetPaths) {
      const absPath = path.resolve(cwd, rawPath);
      if (!fs.existsSync(absPath)) {
        process.stderr.write(`Error: path not found: ${rawPath}\n`);
        process.exit(1);
      }
      collectAuditFiles(absPath, files);
    }

    const reasons = [];
    for (const filePath of files) {
      const stat = fs.statSync(filePath);
      if (stat.size > MAX_AUDIT_FILE_BYTES) {
        continue;
      }
      const buf = fs.readFileSync(filePath);
      if (buf.includes(0)) {
        continue;
      }
      const relPath = path.relative(cwd, filePath) || path.basename(filePath);
      const res = auditFileContent(relPath, buf.toString('utf8'), auditMode);
      filesChecked += 1;
      if (res && Array.isArray(res.findings) && res.findings.length > 0) {
        findings.push(...res.findings);
      }
      if (res && res.action === 'deny') {
        action = 'deny';
        if (res.reason) reasons.push(res.reason);
      } else if (res && res.action === 'warn' && action !== 'deny') {
        action = 'warn';
        if (res.reason) reasons.push(res.reason);
      }
    }
    source = targetPaths.join(', ');
    reason = reasons.join('; ');
  } else {
    try {
      runGit(['rev-parse', '--is-inside-work-tree'], cwd);
    } catch {
      process.stderr.write('Error: not inside a git repository (pass explicit <paths...> or run inside a git repo)\n');
      process.exit(1);
    }

    let diffText = '';
    try {
      if (staged) {
        source = 'git diff --cached';
        diffText = runGit(['diff', '--cached'], cwd);
      } else if (diffRef !== null) {
        source = `git diff ${diffRef}`;
        diffText = runGit(['diff', diffRef], cwd);
      } else {
        let hasHead = false;
        try {
          runGit(['rev-parse', '--verify', 'HEAD'], cwd);
          hasHead = true;
        } catch {
          hasHead = false;
        }
        if (hasHead) {
          source = 'git diff HEAD';
          diffText = runGit(['diff', 'HEAD'], cwd);
        } else {
          source = 'git diff --cached + git diff';
          const stagedDiff = runGit(['diff', '--cached'], cwd);
          const unstagedDiff = runGit(['diff'], cwd);
          const resStaged = evaluateDiffText(stagedDiff, auditMode, { cwd });
          const resUnstaged = evaluateDiffText(unstagedDiff, auditMode, { cwd });
          const seenFiles = new Set();
          for (const d of [stagedDiff, unstagedDiff]) {
            for (const line of d.split(/\r?\n/)) {
              const m = line.match(/^diff --git\s+a\/(.+?)\s+b\/(.+)$/);
              if (m) seenFiles.add(m[2].trim());
            }
          }
          const combinedFindings = [...(resStaged.findings || []), ...(resUnstaged.findings || [])];
          const combinedAction =
            resStaged.action === 'deny' || resUnstaged.action === 'deny'
              ? 'deny'
              : resStaged.action === 'warn' || resUnstaged.action === 'warn'
                ? 'warn'
                : 'allow';
          const combinedReason = [resStaged.reason, resUnstaged.reason].filter(Boolean).join('\n');
          diffText = null;
          action = combinedAction;
          findings = combinedFindings;
          filesChecked = seenFiles.size;
          reason = combinedReason;
        }
      }
    } catch (err) {
      const msg = err && err.stderr ? String(err.stderr).trim() : (err ? err.message : 'git diff failed');
      process.stderr.write(`Error: ${msg}\n`);
      process.exit(1);
    }

    if (diffText !== null) {
      const res = evaluateDiffText(diffText, auditMode, { cwd });
      action = (res && res.action) || 'allow';
      findings = res && Array.isArray(res.findings) ? res.findings : [];
      filesChecked = (res && typeof res.filesChecked === 'number') ? res.filesChecked : 0;
      reason = (res && res.reason) || '';
    }

    const tomlInfo = loadRattleToml(cwd);
    const contractInfo = loadContract(cwd);
    const immCfg = getImmutableConfig(
      tomlInfo ? tomlInfo.config : null,
      contractInfo ? contractInfo.contract : null
    );
    const immRes = checkImmutablePaths(cwd, immCfg, { staged, diffRef });
    if (!immRes.ok) {
      const immFindings = immRes.violations.map((v) => ({
        filePath: v.filePath,
        category: 'immutable_path',
        id: 'immutable-path-violation',
        label: v.reason,
      }));
      findings.push(...immFindings);
      action = 'deny';
      const immReason = `open-rattle (${auditMode}) detected immutable path violation(s): ${immRes.violations.map((v) => v.reason).join('; ')}.`;
      reason = reason ? `${reason}\n${immReason}` : immReason;
    }
  }

  const ok = strict ? action === 'allow' && findings.length === 0 : action !== 'deny';

  if (jsonOut) {
    process.stdout.write(
      `${JSON.stringify(
        {
          ok,
          mode: strict ? 'strict' : 'default',
          action,
          source,
          files_checked: filesChecked,
          findings,
          reason,
        },
        null,
        2
      )}\n`
    );
  } else if (findings.length === 0) {
    process.stdout.write(
      `open-rattle audit: PASS (${source}, ${filesChecked} file${filesChecked === 1 ? '' : 's'} checked, 0 findings)\n`
    );
  } else {
    const tag = action.toUpperCase();
    for (const f of findings) {
      const loc = f.line ? `${f.filePath}:${f.line}` : f.filePath;
      process.stdout.write(`${tag} ${loc} [${f.category}/${f.id}] ${f.label}\n`);
    }
    process.stdout.write(
      `Summary: ${ok ? 'PASS' : 'FAIL'} (${source}, ${filesChecked} file${filesChecked === 1 ? '' : 's'} checked, ${findings.length} finding${findings.length === 1 ? '' : 's'})\n`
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

function cmdDetect(args) {
  const jsonOut = args.includes('--json');
  const agents = probeAgents();
  if (jsonOut) {
    process.stdout.write(`${JSON.stringify(agents, null, 2)}\n`);
    return;
  }
  process.stdout.write(`${formatDetectedAgents(agents)}\n`);
}

function cmdInstall(args) {
  let target = 'auto';
  let targetSet = false;
  let project = false;
  let dryRun = false;
  let force = false;
  let jsonOut = false;

  for (const arg of args) {
    if (arg === '--project') {
      project = true;
    } else if (arg === '--all') {
      target = 'all';
      targetSet = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--json') {
      jsonOut = true;
    } else if (!arg.startsWith('-') && !targetSet) {
      target = arg;
      targetSet = true;
    } else {
      process.stderr.write(`Error: unexpected option "${arg}"\n`);
      process.exit(1);
    }
  }

  const result = installAgent(target, { cwd: process.cwd(), project, dryRun, force });
  if (jsonOut) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    const stream = result.status === 'error' ? process.stderr : process.stdout;
    stream.write(`${formatInstallResult(result)}\n`);
  }
  process.exit(result.status === 'error' ? 1 : 0);
}

function cmdUninstall(args) {
  const scriptPath = path.resolve(__dirname, '..', 'scripts', 'uninstall.js');
  if (!fs.existsSync(scriptPath)) {
    process.stderr.write(`Error: ${scriptPath} not found.\n`);
    process.exit(1);
  }
  const proc = spawnSync(process.execPath, [scriptPath, ...args], { stdio: 'inherit' });
  process.exit(typeof proc.status === 'number' ? proc.status : 1);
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

function cmdGemini(args) {
  const scriptPath = path.resolve(__dirname, '..', 'scripts', 'gemini-hooks.js');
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
  const detectedAgents = probeAgents()
    .filter((agent) => agent.installed)
    .map((agent) => agent.id);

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
    detected_agents: detectedAgents,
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
      `detected_agents: ${report.detected_agents.length > 0 ? report.detected_agents.join(', ') : 'none'}`,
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
    case 'contract':
      cmdContract(rest);
      break;
    case 'check':
      cmdCheck(rest);
      break;
    case 'baseline':
      cmdBaseline(rest);
      break;
    case 'audit':
      cmdAudit(rest);
      break;
    case 'mode':
      cmdMode(rest);
      break;
    case 'selftest':
      cmdSelftest(rest);
      break;
    case 'detect':
      cmdDetect(rest);
      break;
    case 'install':
      cmdInstall(rest);
      break;
    case 'uninstall':
      cmdUninstall(rest);
      break;
    case 'cursor':
      cmdCursor(rest);
      break;
    case 'gemini':
      cmdGemini(rest);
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
