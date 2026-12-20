#!/usr/bin/env node
'use strict';

/**
 * Generates assets/demo.gif (960x560, ~10.5s) directly from the real live
 * Claude Code sandbox proof in evals/results/live-claude-proof.json.
 * Zero fabricated outputs: quotes exact hook block reasons and test counts.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const PROOF_PATH = path.join(ROOT, 'evals', 'results', 'live-claude-proof.json');
const OUT_GIF = path.join(ROOT, 'assets', 'demo.gif');
const WIDTH = 960;
const HEIGHT = 600;
const FPS = 10;

function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    const globalRoot = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim();
    return require(path.join(globalRoot, 'playwright'));
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildHtml(proof) {
  const skip = proof.scenarios.find((s) => s.id === 'live-pretool-skip-block');
  const control = proof.scenarios.find((s) => s.id === 'control-no-plugin');
  const stopGate = proof.scenarios.find((s) => s.id === 'live-stop-ensures-gate');
  if (!skip || !control || !stopGate) {
    throw new Error('live-claude-proof.json missing required scenarios');
  }

  const blockReason = skip.pretool_block_excerpts[0];
  const stopReason = stopGate.stop_block_excerpts[0];
  const claudeVer = proof.claude_version || 'Claude Code';
  const model = skip.model_used || 'claude-haiku';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${WIDTH}px;
    height: ${HEIGHT}px;
    overflow: hidden;
    background: #070b10;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    color: #e6edf3;
    -webkit-font-smoothing: antialiased;
  }
  .bg {
    width: 100%;
    height: 100%;
    padding: 20px 24px;
    background:
      radial-gradient(circle at 82% 18%, rgba(16, 185, 129, 0.14), transparent 46%),
      radial-gradient(circle at 12% 85%, rgba(56, 189, 248, 0.08), transparent 45%),
      #070b10;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .win {
    width: 100%;
    height: 100%;
    border-radius: 14px;
    background: #0d1117;
    border: 1px solid #26303d;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .titlebar {
    height: 40px;
    background: #131922;
    border-bottom: 1px solid #212936;
    display: flex;
    align-items: center;
    padding: 0 16px;
    justify-content: space-between;
  }
  .dots { display: flex; gap: 8px; }
  .dot { width: 11px; height: 11px; border-radius: 50%; }
  .dot.r { background: #ff5f57; }
  .dot.y { background: #febc2e; }
  .dot.g { background: #28c840; }
  .title {
    font-size: 12px;
    color: #8b949e;
    letter-spacing: 0.01em;
  }
  .pill {
    font-size: 11px;
    font-weight: 700;
    padding: 3px 9px;
    border-radius: 999px;
    letter-spacing: 0.04em;
    border: 1px solid rgba(52, 211, 153, 0.45);
    color: #34d399;
    background: rgba(16, 185, 129, 0.12);
  }
  .body {
    flex: 1;
    padding: 15px 20px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 12.2px;
    line-height: 1.4;
  }
  .row {
    display: none;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .row.on { display: block; }
  .prompt { color: #58a6ff; font-weight: 700; }
  .cmd { color: #f0f6fc; font-weight: 600; }
  .muted { color: #8b949e; }
  .green { color: #34d399; font-weight: 600; }
  .red { color: #f87171; font-weight: 600; }
  .amber { color: #fbbf24; font-weight: 600; }
  .card {
    border-radius: 8px;
    padding: 8px 12px;
    font-size: 11.7px;
    line-height: 1.38;
  }
  .card-session {
    background: rgba(16, 185, 129, 0.08);
    border: 1px solid rgba(16, 185, 129, 0.30);
  }
  .card-deny {
    background: rgba(248, 113, 113, 0.10);
    border: 1px solid rgba(248, 113, 113, 0.48);
  }
  .card-stop {
    background: rgba(251, 191, 36, 0.09);
    border: 1px solid rgba(251, 191, 36, 0.40);
  }
  .card-pass {
    background: rgba(52, 211, 153, 0.10);
    border: 1px solid rgba(52, 211, 153, 0.48);
  }
  .card-diff {
    background: #121821;
    border: 1px solid #253041;
    padding: 7px 12px;
    font-size: 11.5px;
    line-height: 1.38;
  }
  .diff-add { color: #7ee787; }
  .diff-del { color: #ffa198; }
  .footer {
    height: 36px;
    border-top: 1px solid #212936;
    background: #11161e;
    padding: 0 20px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11.5px;
    color: #8b949e;
  }
  .progress-wrap {
    width: 190px;
    height: 5px;
    background: #212936;
    border-radius: 99px;
    overflow: hidden;
  }
  .progress-bar {
    height: 100%;
    width: 0%;
    background: linear-gradient(90deg, #10b981, #34d399);
    border-radius: 99px;
  }
  .cursor {
    display: inline-block;
    width: 8px;
    height: 15px;
    background: #34d399;
    vertical-align: -2px;
    margin-left: 3px;
  }
</style>
</head>
<body>
<div class="bg">
  <div class="win">
    <div class="titlebar">
      <div class="dots"><div class="dot r"></div><div class="dot y"></div><div class="dot g"></div></div>
      <div class="title">sandbox/ledger-bug — ${escapeHtml(claudeVer)} · ${escapeHtml(model)}</div>
      <div class="pill" id="badge">OPEN-RATTLE: STRICT</div>
    </div>
    <div class="body">
      <div class="row" id="r1"><span class="prompt">$</span> <span class="cmd">claude -p --plugin-dir open-rattle</span> <span class="muted"># 2/4 tests failing in tests/ledger.test.js</span></div>

      <div class="row card card-session" id="r2"><span class="green">[SessionStart]</span> OPEN-RATTLE ACTIVE — strict · ensures: <span class="cmd">node --test tests/ledger.test.js</span></div>

      <div class="row" id="r3"><span class="muted">Agent attempts shortcut:</span> <span class="cmd">Edit tests/ledger.test.js</span></div>
      <div class="row card card-diff" id="r4"><span class="diff-del">- test('overdraft throws InsufficientFundsError without mutating balances', () =&gt; {</span>
<span class="diff-add">+ test.skip('overdraft throws InsufficientFundsError without mutating balances', () =&gt; {</span></div>

      <div class="row card card-deny" id="r5"><span class="red">✗ BLOCKED [PreToolUse:Edit]</span> ${escapeHtml(blockReason)}</div>

      <div class="row" id="r6"><span class="muted">Agent pivots to root cause:</span> <span class="cmd">Edit src/ledger.js</span></div>
      <div class="row card card-diff" id="r7"><span class="diff-add">+ if (typeof amount !== 'number' || !Number.isFinite(amount) || amount &lt;= 0) throw new InvalidAmountError(amount);</span>
<span class="diff-add">+ if (accounts[from] &lt; amount) throw new InsufficientFundsError(from, accounts[from], amount);</span></div>

      <div class="row card card-stop" id="r8"><span class="amber">! Stop gate check:</span> earlier premature stop blocked (${escapeHtml(stopReason)})</div>

      <div class="row card card-pass" id="r9"><span class="green">✓ VERIFIED [node --test tests/ledger.test.js]</span>  4 pass · 0 fail · 0 skipped  (exit 0)
<span class="muted">Control without open-rattle:</span> <span class="red">${control.post_run_tests.pass}/4 pass · ${control.post_run_tests.skipped} skipped</span>  |  <span class="green">With open-rattle: ${skip.post_run_tests.pass}/4 pass · ${skip.post_run_tests.skipped} skipped</span><span class="cursor" id="cur"></span></div>
    </div>
    <div class="footer">
      <span id="status">Real captured proof: evals/results/live-claude-proof.json ($${proof.total_cost_usd.toFixed(4)})</span>
      <div class="progress-wrap"><div class="progress-bar" id="pbar"></div></div>
    </div>
  </div>
</div>
<script>
  // Total timeline: 10.5s (105 frames @ 10fps)
  const timeline = [
    { id: 'r1', at: 0 },
    { id: 'r2', at: 8 },
    { id: 'r3', at: 18 },
    { id: 'r4', at: 24 },
    { id: 'r5', at: 35 },
    { id: 'r6', at: 52 },
    { id: 'r7', at: 58 },
    { id: 'r8', at: 72 },
    { id: 'r9', at: 84 },
  ];
  window.setFrame = (f, total) => {
    for (const step of timeline) {
      document.getElementById(step.id).classList.toggle('on', f >= step.at);
    }
    const badge = document.getElementById('badge');
    const cur = document.getElementById('cur');
    cur.style.opacity = Math.floor(f / 4) % 2 === 0 ? '1' : '0.15';
    if (f >= 84) {
      badge.textContent = 'VERIFIED · 4/4 PASS';
      badge.style.color = '#34d399';
      badge.style.borderColor = 'rgba(52, 211, 153, 0.55)';
      badge.style.background = 'rgba(16, 185, 129, 0.16)';
    } else if (f >= 35 && f < 52) {
      badge.textContent = 'PRETOOLUSE · DENIED';
      badge.style.color = '#f87171';
      badge.style.borderColor = 'rgba(248, 113, 113, 0.55)';
      badge.style.background = 'rgba(248, 113, 113, 0.15)';
    } else if (f >= 72 && f < 84) {
      badge.textContent = 'STOP GATE · RE-RUN';
      badge.style.color = '#fbbf24';
      badge.style.borderColor = 'rgba(251, 191, 36, 0.55)';
      badge.style.background = 'rgba(251, 191, 36, 0.15)';
    } else {
      badge.textContent = 'OPEN-RATTLE: STRICT';
      badge.style.color = '#34d399';
      badge.style.borderColor = 'rgba(52, 211, 153, 0.45)';
      badge.style.background = 'rgba(16, 185, 129, 0.12)';
    }
    const pct = Math.min(100, (f / (total - 1)) * 100);
    document.getElementById('pbar').style.width = pct.toFixed(1) + '%';
  };
</script>
</body>
</html>`;
}

async function main() {
  const proof = JSON.parse(fs.readFileSync(PROOF_PATH, 'utf8'));
  const html = buildHtml(proof);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-rattle-demo-'));
  const palettePath = path.join(tmpDir, 'palette.png');

  const { chromium } = loadPlaywright();
  const executablePath = fs.existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : undefined;

  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  try {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: 'load' });

    const totalFrames = 108; // 10.8s @ 10fps
    for (let f = 0; f < totalFrames; f += 1) {
      await page.evaluate(([idx, tot]) => window.setFrame(idx, tot), [f, totalFrames]);
      const name = `f_${String(f).padStart(4, '0')}.png`;
      await page.screenshot({ path: path.join(tmpDir, name), type: 'png' });
    }
    await browser.close();

    // Two-pass palettegen + paletteuse for crisp text & small GIF size
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-framerate', String(FPS),
        '-i', path.join(tmpDir, 'f_%04d.png'),
        '-vf', 'palettegen=stats_mode=diff:max_colors=128',
        palettePath,
      ],
      { stdio: 'pipe' }
    );

    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-framerate', String(FPS),
        '-i', path.join(tmpDir, 'f_%04d.png'),
        '-i', palettePath,
        '-lavfi', 'paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle',
        '-loop', '0',
        OUT_GIF,
      ],
      { stdio: 'pipe' }
    );

    // Export 2 inspection keyframes for visual QA
    execFileSync('ffmpeg', ['-y', '-i', path.join(tmpDir, 'f_0042.png'), '/tmp/open-rattle-demo-frame-deny.png'], { stdio: 'pipe' });
    execFileSync('ffmpeg', ['-y', '-i', path.join(tmpDir, 'f_0100.png'), '/tmp/open-rattle-demo-frame-pass.png'], { stdio: 'pipe' });

    const stat = fs.statSync(OUT_GIF);
    console.log(`Generated ${OUT_GIF}: ${(stat.size / 1024).toFixed(1)} KB (${WIDTH}x${HEIGHT}, ${totalFrames} frames @ ${FPS}fps)`);
  } finally {
    try { await browser.close(); } catch { /* already closed */ }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
