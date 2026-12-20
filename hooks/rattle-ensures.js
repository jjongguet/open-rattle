'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { normalizeMode, getDefaultMode, getStateDir } = require('./rattle-config');
const {
  isCursor,
  isAntigravity,
  isGemini,
  isAntigravityPayload,
  readMode,
  writeOut,
  readStdinWithFallback,
} = require('./rattle-runtime');
const { findActiveContractFiles } = require('./rattle-instructions');
const { evaluateTestRunnerTruth, loadBaseline, checkImmutablePaths } = require('./rattle-test-truth');

const DEFAULT_MAX_BLOCKS = 3;
const DEFAULT_BUDGET_SECS = 20;
const DEFAULT_RULE_TIMEOUT_SECS = 10;
const MAX_STDERR_SNIPPET = 240;

function stripTomlComment(line) {
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inDouble) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (inSingle) {
      if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (ch === '"') {
      inDouble = true;
    } else if (ch === "'") {
      inSingle = true;
    } else if (ch === '#') {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseTomlStringArray(inner) {
  const items = [];
  let i = 0;
  while (i < inner.length) {
    while (i < inner.length && /[\s,]/.test(inner[i])) i += 1;
    if (i >= inner.length) break;
    const ch = inner[i];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      let buf = '';
      let escaped = false;
      while (j < inner.length) {
        const c = inner[j];
        if (quote === '"' && escaped) {
          if (c === 'n') buf += '\n';
          else if (c === 't') buf += '\t';
          else if (c === 'r') buf += '\r';
          else buf += c;
          escaped = false;
        } else if (quote === '"' && c === '\\') {
          escaped = true;
        } else if (c === quote) {
          break;
        } else {
          buf += c;
        }
        j += 1;
      }
      if (j < inner.length && inner[j] === quote) {
        items.push(buf);
        i = j + 1;
        continue;
      }
    }
    break;
  }
  return items;
}

function parseTomlValue(raw) {
  const val = raw.trim();
  if (!val) return '';

  if (val.startsWith('[') && val.endsWith(']') && val.length >= 2) {
    return parseTomlStringArray(val.slice(1, -1));
  }
  if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) {
    const inner = val.slice(1, -1);
    return inner.replace(/\\(["\\ntr])/g, (_, ch) => {
      if (ch === 'n') return '\n';
      if (ch === 't') return '\t';
      if (ch === 'r') return '\r';
      return ch;
    });
  }
  if (val.startsWith("'") && val.endsWith("'") && val.length >= 2) {
    return val.slice(1, -1);
  }
  if (val === 'true') return true;
  if (val === 'false') return false;
  if (/^-?\d+$/.test(val)) return parseInt(val, 10);
  if (/^-?\d+\.\d+$/.test(val)) return parseFloat(val);
  return val;
}

function parseSimpleRattleToml(text) {
  const result = {
    mode: null,
    immutable_tests: false,
    immutable_paths: [],
    circuit_breaker: {
      max_consecutive_blocks: DEFAULT_MAX_BLOCKS,
      total_ensures_budget_secs: DEFAULT_BUDGET_SECS,
    },
    ensures: [],
  };

  if (typeof text !== 'string') return result;
  const clean = text.startsWith('\uFEFF') ? text.slice(1) : text;
  const lines = clean.split(/\r?\n/);

  let section = 'root';
  let currentEnsure = null;

  for (const rawLine of lines) {
    const line = stripTomlComment(rawLine).trim();
    if (!line) continue;

    if (line === '[[ensures]]') {
      section = 'ensures';
      currentEnsure = {};
      result.ensures.push(currentEnsure);
      continue;
    }
    if (line === '[circuit_breaker]') {
      section = 'circuit_breaker';
      currentEnsure = null;
      continue;
    }
    if (line.startsWith('[')) {
      section = 'other';
      currentEnsure = null;
      continue;
    }

    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const value = parseTomlValue(line.slice(eqIdx + 1));

    if (section === 'root' && key === 'mode') {
      result.mode = typeof value === 'string' ? normalizeMode(value) : null;
    } else if (section === 'root' && key === 'immutable_tests') {
      if (typeof value === 'boolean') {
        result.immutable_tests = value;
      }
    } else if (section === 'root' && key === 'immutable_paths') {
      if (Array.isArray(value)) {
        result.immutable_paths = value.filter((item) => typeof item === 'string' && item.trim());
      }
    } else if (section === 'circuit_breaker') {
      if (key === 'max_consecutive_blocks' || key === 'total_ensures_budget_secs') {
        if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
          result.circuit_breaker[key] = value;
        }
      }
    } else if (section === 'ensures' && currentEnsure) {
      if (
        key === 'name' ||
        key === 'cmd' ||
        key === 'cwd' ||
        key === 'expect_exit' ||
        key === 'expect_stdout_contains' ||
        key === 'expect_stdout_eq' ||
        key === 'timeout_secs'
      ) {
        currentEnsure[key] = value;
      } else if (key === 'allow_skipped' && typeof value === 'boolean') {
        currentEnsure[key] = value;
      }
    }
  }

  return result;
}

function loadRattleToml(cwd = process.cwd()) {
  const active = findActiveContractFiles(cwd);
  if (!active.tomlPath) return null;
  try {
    const raw = fs.readFileSync(active.tomlPath, 'utf8');
    return {
      config: parseSimpleRattleToml(raw),
      path: active.tomlPath,
      root: active.root || path.dirname(active.tomlPath),
    };
  } catch {
    return null;
  }
}

function loadContract(cwd = process.cwd()) {
  const active = findActiveContractFiles(cwd);
  if (!active.contractPath) return null;
  try {
    const raw = fs.readFileSync(active.contractPath, 'utf8');
    const clean = raw.startsWith('\uFEFF') ? raw.slice(1) : raw;
    const parsed = JSON.parse(clean);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return {
      contract: parsed,
      path: active.contractPath,
      root: active.root || path.dirname(path.dirname(active.contractPath)),
    };
  } catch {
    return null;
  }
}

function combineEnsures(tomlCfg, contract) {
  const combined = [];
  if (tomlCfg && Array.isArray(tomlCfg.ensures)) {
    for (const rule of tomlCfg.ensures) {
      if (rule && typeof rule.cmd === 'string' && rule.cmd.trim()) {
        combined.push(rule);
      }
    }
  }
  if (contract && Array.isArray(contract.ensures)) {
    for (const rule of contract.ensures) {
      if (rule && typeof rule.cmd === 'string' && rule.cmd.trim()) {
        combined.push(rule);
      }
    }
  }
  return combined;
}

function trimStderrSnippet(stderr) {
  if (typeof stderr !== 'string') return '';
  const trimmed = stderr.trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  return trimmed.length > MAX_STDERR_SNIPPET ? `${trimmed.slice(0, MAX_STDERR_SNIPPET)}...` : trimmed;
}

function getImmutableConfig(tomlCfg, contract) {
  const immutable_tests = Boolean(
    (tomlCfg && tomlCfg.immutable_tests === true) || (contract && contract.immutable_tests === true)
  );
  const paths = [];
  const seen = new Set();
  for (const src of [tomlCfg, contract]) {
    if (src && Array.isArray(src.immutable_paths)) {
      for (const p of src.immutable_paths) {
        if (typeof p === 'string' && p.trim() && !seen.has(p.trim())) {
          seen.add(p.trim());
          paths.push(p.trim());
        }
      }
    }
  }
  return { immutable_tests, immutable_paths: paths };
}

function getUnmetChecks(contract) {
  if (!contract || !contract.checks || typeof contract.checks !== 'object' || Array.isArray(contract.checks)) {
    return [];
  }
  return Object.entries(contract.checks)
    .filter(([, value]) => value !== true)
    .map(([key]) => key);
}

function runEnsuresRules(rules, cwd = process.cwd(), budgetSecs = DEFAULT_BUDGET_SECS, opts = {}) {
  const startMs = Date.now();
  const totalBudgetMs = Math.max(1000, (Number(budgetSecs) > 0 ? Number(budgetSecs) : DEFAULT_BUDGET_SECS) * 1000);
  const baselineRoot = (opts && opts.root) || cwd;
  const baseline = opts && opts.baseline !== undefined ? opts.baseline : loadBaseline(baselineRoot);
  const results = [];
  let passed = 0;
  let failed = 0;

  for (let i = 0; i < rules.length; i += 1) {
    const rule = rules[i];
    const name = typeof rule.name === 'string' && rule.name.trim() ? rule.name.trim() : `ensures-${i + 1}`;
    const cmd = String(rule.cmd);
    const elapsed = Date.now() - startMs;
    const remainingMs = totalBudgetMs - elapsed;

    if (remainingMs <= 0) {
      failed += 1;
      results.push({
        name,
        cmd,
        ok: false,
        exitCode: null,
        duration_ms: 0,
        error: `total ensures budget (${Math.round(totalBudgetMs / 1000)}s) exceeded`,
      });
      continue;
    }

    const ruleTimeoutSecs =
      typeof rule.timeout_secs === 'number' && rule.timeout_secs > 0
        ? rule.timeout_secs
        : DEFAULT_RULE_TIMEOUT_SECS;
    const timeoutMs = Math.min(remainingMs, Math.max(100, Math.round(ruleTimeoutSecs * 1000)));
    const ruleCwd = typeof rule.cwd === 'string' && rule.cwd.trim() ? path.resolve(cwd, rule.cwd) : cwd;
    const expectExit = typeof rule.expect_exit === 'number' ? rule.expect_exit : 0;

    // shell: true uses /bin/sh -c on Unix and cmd.exe /d /s /c with windowsVerbatimArguments on Windows,
    // avoiding libuv escaping quotes in commands like `node -e "process.exit(1)"`.
    const ruleStartMs = Date.now();
    const proc = spawnSync(cmd, {
      shell: true,
      cwd: ruleCwd,
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const duration_ms = Math.max(0, Date.now() - ruleStartMs);

    const stdout = typeof proc.stdout === 'string' ? proc.stdout : '';
    const stderr = typeof proc.stderr === 'string' ? proc.stderr : '';
    const stderrSnippet = trimStderrSnippet(stderr);
    const errors = [];

    if (proc.error) {
      if (proc.error.code === 'ETIMEDOUT') {
        const fmtTimeout = timeoutMs < 1000 ? `${timeoutMs}ms` : `${Math.round(timeoutMs / 1000)}s`;
        errors.push(`timed out after ${fmtTimeout}`);
      } else {
        errors.push(`spawn error: ${proc.error.message}`);
      }
    } else if (proc.status !== expectExit) {
      errors.push(`exit ${proc.status} (expected ${expectExit})`);
    }

    if (!proc.error && typeof rule.expect_stdout_contains === 'string') {
      if (!stdout.includes(rule.expect_stdout_contains)) {
        errors.push(`stdout missing "${rule.expect_stdout_contains}"`);
      }
    }

    if (!proc.error && typeof rule.expect_stdout_eq === 'string') {
      const actualEq = stdout.replace(/[\r\n]+$/, '');
      const expectedEq = rule.expect_stdout_eq.replace(/[\r\n]+$/, '');
      if (actualEq !== expectedEq) {
        errors.push(`stdout "${actualEq.slice(0, 120)}" != expected "${expectedEq.slice(0, 120)}"`);
      }
    }

    if (!proc.error && proc.status === expectExit && expectExit === 0) {
      const truth = evaluateTestRunnerTruth({ ...rule, name, cmd }, stdout, stderr, baseline);
      if (!truth.ok) {
        errors.push(...truth.errors);
      }
    }

    if (errors.length === 0) {
      passed += 1;
      results.push({ name, cmd, ok: true, exitCode: proc.status, duration_ms });
    } else {
      failed += 1;
      const errDetail = stderrSnippet ? `${errors.join('; ')} | stderr: ${stderrSnippet}` : errors.join('; ');
      results.push({ name, cmd, ok: false, exitCode: proc.status, duration_ms, error: errDetail });
    }
  }

  return {
    ok: failed === 0,
    passed,
    failed,
    results,
    elapsedMs: Date.now() - startMs,
  };
}

function extractOpenGoals(contract) {
  if (!contract || !Array.isArray(contract.open_goals)) return [];
  return contract.open_goals
    .map((item) => (typeof item === 'string' ? item.trim() : item == null ? '' : String(item).trim()))
    .filter(Boolean);
}

function runContractCheck(cwd = process.cwd()) {
  const tomlInfo = loadRattleToml(cwd);
  const contractInfo = loadContract(cwd);
  const hasContract = Boolean(tomlInfo || contractInfo);

  const tomlCfg = tomlInfo ? tomlInfo.config : null;
  const contract = contractInfo ? contractInfo.contract : null;
  const status = contract && typeof contract.status === 'string' ? contract.status.trim().toLowerCase() : '';
  const isExempt = status === 'blocked' || status === 'deferred';

  const unmetChecks =
    !isExempt && (status === 'open' || status === 'done' || status === 'closed')
      ? getUnmetChecks(contract)
      : [];

  const openGoals =
    !isExempt && (status === 'open' || status === 'done' || status === 'closed')
      ? extractOpenGoals(contract)
      : [];

  const rules = combineEnsures(tomlCfg, contract);
  const execRoot = (contractInfo && contractInfo.root) || (tomlInfo && tomlInfo.root) || cwd;
  const budgetSecs =
    (tomlCfg && tomlCfg.circuit_breaker.total_ensures_budget_secs) ||
    DEFAULT_BUDGET_SECS;

  const immutableRes = !isExempt
    ? checkImmutablePaths(execRoot, getImmutableConfig(tomlCfg, contract))
    : { ok: true, violations: [] };

  const run =
    !isExempt && rules.length > 0
      ? runEnsuresRules(rules, execRoot, budgetSecs, { root: execRoot })
      : { ok: true, passed: 0, failed: 0, results: [], elapsedMs: 0 };

  const hasDoneFalseChecks = (status === 'done' || status === 'closed') && unmetChecks.length > 0;
  const hasDoneOpenGoals = (status === 'done' || status === 'closed') && openGoals.length > 0;
  const ok = isExempt
    ? true
    : run.ok && immutableRes.ok && status !== 'open' && !hasDoneFalseChecks && !hasDoneOpenGoals;

  return {
    hasContract,
    ok,
    toml_file: tomlInfo ? tomlInfo.path : null,
    contract_file: contractInfo ? contractInfo.path : null,
    contract_status: status || null,
    unmet_checks: unmetChecks,
    open_goals: openGoals,
    immutable_violations: immutableRes.violations,
    passed: run.passed,
    failed: run.failed,
    elapsed_ms: run.elapsedMs,
    results: run.results,
  };
}

function readStopState(filePath) {
  const empty = {
    consecutive_blocks: 0,
    last_msg_hash: '',
    last_user_input: '',
    last_execution_num: null,
    last_continuation_active: false,
  };
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return empty;
    return {
      consecutive_blocks: Number.isInteger(parsed.consecutive_blocks) ? parsed.consecutive_blocks : 0,
      last_msg_hash: typeof parsed.last_msg_hash === 'string' ? parsed.last_msg_hash : '',
      last_user_input: typeof parsed.last_user_input === 'string' ? parsed.last_user_input : '',
      last_execution_num: typeof parsed.last_execution_num === 'number' ? parsed.last_execution_num : null,
      last_continuation_active: Boolean(parsed.last_continuation_active),
    };
  } catch {
    return empty;
  }
}

function writeStopStateAtomic(filePath, state) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    const fd = fs.openSync(tmpPath, 'wx', 0o600);
    try {
      fs.writeFileSync(fd, `${JSON.stringify(state)}\n`, 'utf8');
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpPath, filePath);
  } catch {
    // non-fatal circuit-breaker persistence error
  }
}

function sanitizeSessionId(raw) {
  const cleaned = String(raw || 'default').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 128);
  return cleaned || 'default';
}

function evaluateStop(payload, opts = {}) {
  if (process.env.OPEN_RATTLE_BYPASS === '1' || process.env.OPEN_RATTLE_ENSURES === '0') {
    return { shouldBlock: false, gate: 'allow_bypass', reason: '' };
  }

  const data = payload && typeof payload === 'object' ? payload : {};
  const cwd = (typeof data.cwd === 'string' && data.cwd) || opts.cwd || process.cwd();

  const tomlInfo = loadRattleToml(cwd);
  const contractInfo = loadContract(cwd);

  if (!tomlInfo && !contractInfo) {
    return { shouldBlock: false, gate: 'allow_no_contract', reason: '' };
  }

  const effectiveMode =
    normalizeMode(opts.mode) ||
    readMode() ||
    (tomlInfo && tomlInfo.config && tomlInfo.config.mode) ||
    getDefaultMode();

  if (effectiveMode === 'off') {
    return { shouldBlock: false, gate: 'mode_off', reason: '' };
  }

  const terminationReason =
    typeof data.termination_reason === 'string' && data.termination_reason
      ? data.termination_reason
      : typeof data.terminationReason === 'string' && data.terminationReason
        ? data.terminationReason
        : '';

  if (terminationReason && terminationReason !== 'NO_TOOL_CALL') {
    return { shouldBlock: false, gate: 'allow_termination_reason', reason: '' };
  }

  const fullyIdle =
    data.fully_idle !== undefined ? data.fully_idle : data.fullyIdle;
  if (
    fullyIdle === false ||
    (Array.isArray(data.background_tasks) && data.background_tasks.length > 0)
  ) {
    return { shouldBlock: false, gate: 'allow_background_tasks', reason: '' };
  }

  const contract = contractInfo ? contractInfo.contract : null;
  const status = contract && typeof contract.status === 'string' ? contract.status.trim().toLowerCase() : '';
  if (status === 'blocked' || status === 'deferred') {
    return { shouldBlock: false, gate: 'allow_contract_blocked', reason: '' };
  }

  const stateDir = opts.stateDir || getStateDir();
  const sessionId = sanitizeSessionId(
    data.session_id || data.conversation_id || data.conversationId || 'default'
  );
  const cbPath = path.join(stateDir, 'stop-state', `${sessionId}.json`);
  const state = readStopState(cbPath);

  const userInput =
    typeof data.last_user_input === 'string'
      ? data.last_user_input
      : typeof data.lastUserInput === 'string'
        ? data.lastUserInput
        : '';
  const executionNum =
    typeof data.execution_num === 'number'
      ? data.execution_num
      : typeof data.executionNum === 'number'
        ? data.executionNum
        : null;
  const continuationActive = Boolean(
    data.continuation_active || data.stop_hook_active || data.continuationActive
  );
  const assistantMsg =
    typeof data.last_assistant_message === 'string'
      ? data.last_assistant_message
      : typeof data.assistant_message === 'string'
        ? data.assistant_message
        : '';

  const userInputChanged = Boolean(
    userInput &&
      ((state.last_user_input && userInput !== state.last_user_input) ||
        (!state.last_user_input && state.consecutive_blocks > 0))
  );
  const continuationReset = state.last_continuation_active === true && !continuationActive;
  const executionReset =
    executionNum === 0 &&
    !continuationActive &&
    (state.consecutive_blocks > 0 ||
      (state.last_execution_num !== null && state.last_execution_num > 0) ||
      state.last_continuation_active);

  if (userInputChanged || continuationReset || executionReset) {
    state.consecutive_blocks = 0;
    state.last_msg_hash = '';
  }

  let candidateGate = '';
  let candidateReason = '';
  let runResults = null;

  const tomlCfg = tomlInfo ? tomlInfo.config : null;
  const execRoot = (contractInfo && contractInfo.root) || (tomlInfo && tomlInfo.root) || cwd;
  const doneFalseChecks =
    status === 'done' || status === 'closed' ? getUnmetChecks(contract) : [];
  const openGoals =
    status === 'done' || status === 'closed' ? extractOpenGoals(contract) : [];

  if (status === 'open') {
    const unmet = getUnmetChecks(contract);
    candidateGate = 'block_contract_open';
    candidateReason =
      unmet.length > 0
        ? `open-rattle: .rattle/contract.json is still "open" with unmet checks: ${unmet.join(', ')}. Close open goals with real checks (or mark "blocked"/"deferred" if escalated).`
        : 'open-rattle: .rattle/contract.json status is still "open". Verify all ensures and update status to "done" (or "blocked"/"deferred").';
  } else if (doneFalseChecks.length > 0) {
    candidateGate = 'block_done_false_checks';
    candidateReason = `open-rattle: .rattle/contract.json status is "${status}" with unmet checks: ${doneFalseChecks.join(', ')}. Verify every check before marking "${status}" (or mark "blocked"/"deferred" if escalated).`;
  } else if (openGoals.length > 0) {
    const MAX_SHOWN = 10;
    const shown = openGoals.slice(0, MAX_SHOWN).join('; ');
    const extra = openGoals.length > MAX_SHOWN ? ` (+${openGoals.length - MAX_SHOWN} more)` : '';
    candidateGate = 'block_open_goals';
    candidateReason = `open-rattle: .rattle/contract.json status is "${status}" but ${openGoals.length} open_goals remain: ${shown}${extra}. Close open goals with real checks (or mark "blocked"/"deferred" if escalated).`;
  } else {
    const immutableRes = checkImmutablePaths(execRoot, getImmutableConfig(tomlCfg, contract));
    if (!immutableRes.ok) {
      const shown = immutableRes.violations.slice(0, 10).map((v) => v.reason).join('; ');
      const extra =
        immutableRes.violations.length > 10
          ? ` (+${immutableRes.violations.length - 10} more)`
          : '';
      candidateGate = 'block_immutable_tests';
      candidateReason = `open-rattle: immutable test/path violation detected (${immutableRes.violations.length}): ${shown}${extra}. Revert edits to protected files instead of altering them.`;
    } else {
      const rules = combineEnsures(tomlCfg, contract);
      if (rules.length === 0) {
        state.consecutive_blocks = 0;
        state.last_msg_hash = '';
        state.last_user_input = userInput || state.last_user_input;
        state.last_execution_num = executionNum;
        state.last_continuation_active = continuationActive;
        writeStopStateAtomic(cbPath, state);
        return { shouldBlock: false, gate: 'allow_no_ensures', reason: '' };
      }

      const budgetSecs =
        (tomlCfg && tomlCfg.circuit_breaker.total_ensures_budget_secs) ||
        DEFAULT_BUDGET_SECS;
      const run = runEnsuresRules(rules, execRoot, budgetSecs, { root: execRoot });
      runResults = run.results;

      if (run.ok) {
        state.consecutive_blocks = 0;
        state.last_msg_hash = '';
        state.last_user_input = userInput || state.last_user_input;
        state.last_execution_num = executionNum;
        state.last_continuation_active = continuationActive;
        writeStopStateAtomic(cbPath, state);
        return { shouldBlock: false, gate: 'allow_ensures_passed', reason: '', results: run.results };
      }

      const failures = run.results
        .filter((r) => !r.ok)
        .map((r) => `- ${r.name} (\`${r.cmd}\`): ${r.error}`);
      candidateGate = 'block_ensures_failed';
      candidateReason = `open-rattle ensures check failed (${run.failed}/${run.results.length}):\n${failures.join('\n')}`;
    }
  }

  const maxBlocks =
    (tomlInfo && tomlInfo.config && tomlInfo.config.circuit_breaker.max_consecutive_blocks) ||
    DEFAULT_MAX_BLOCKS;

  if (state.consecutive_blocks >= maxBlocks) {
    state.last_user_input = userInput || state.last_user_input;
    state.last_execution_num = executionNum;
    state.last_continuation_active = continuationActive;
    writeStopStateAtomic(cbPath, state);
    return { shouldBlock: false, gate: 'allow_circuit_breaker', reason: '', results: runResults };
  }

  const msgHash = assistantMsg ? crypto.createHash('sha256').update(assistantMsg).digest('hex') : '';
  if (msgHash && state.consecutive_blocks >= 1 && msgHash === state.last_msg_hash) {
    state.last_user_input = userInput || state.last_user_input;
    state.last_execution_num = executionNum;
    state.last_continuation_active = continuationActive;
    writeStopStateAtomic(cbPath, state);
    return { shouldBlock: false, gate: 'allow_duplicate_hash', reason: '', results: runResults };
  }

  state.consecutive_blocks += 1;
  state.last_msg_hash = msgHash;
  state.last_user_input = userInput || state.last_user_input;
  state.last_execution_num = executionNum;
  state.last_continuation_active = continuationActive;
  writeStopStateAtomic(cbPath, state);

  return {
    shouldBlock: true,
    gate: candidateGate,
    reason: candidateReason,
    ...(runResults ? { results: runResults } : {}),
  };
}

function isMainEntry(moduleObj) {
  if (require.main === moduleObj) return true;
  const arg1 = process.argv[1];
  if (typeof arg1 !== 'string') return false;
  const normArg = arg1.replace(/\\/g, '/');
  const file = path.basename(moduleObj.filename);
  return normArg === file || normArg.endsWith(`/${file}`);
}

if (isMainEntry(module)) {
  readStdinWithFallback(1000, (raw) => {
    let payload = null;
    if (raw && raw.trim()) {
      try {
        payload = JSON.parse(raw);
      } catch {
        writeOut('{}');
        return;
      }
    }
    if (!payload || typeof payload !== 'object') {
      writeOut('{}');
      return;
    }

    let result;
    try {
      result = evaluateStop(payload);
    } catch {
      writeOut('{}');
      return;
    }

    if (!result.shouldBlock) {
      writeOut('{}');
      return;
    }

    if (isCursor) {
      writeOut(JSON.stringify({ followup_message: result.reason }));
    } else if (isAntigravity || isAntigravityPayload(payload)) {
      writeOut(JSON.stringify({ decision: 'continue', reason: result.reason }));
    } else if (isGemini) {
      writeOut(JSON.stringify({ decision: 'deny', reason: result.reason }));
    } else {
      writeOut(JSON.stringify({ decision: 'block', reason: result.reason }));
    }
  });
}

module.exports = {
  parseSimpleRattleToml,
  loadRattleToml,
  loadContract,
  combineEnsures,
  getImmutableConfig,
  runEnsuresRules,
  runContractCheck,
  evaluateStop,
};
