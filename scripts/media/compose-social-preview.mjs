#!/usr/bin/env node
/**
 * Compose the 1280x640 GitHub Social Preview OG card (assets/social-preview.png)
 * by pairing the raytraced Blender 3D Proof-Turnstile emblem with crisp HTML/CSS typography
 * rendered via Playwright Chromium at 2x scale and Lanczos-downscaled with ffmpeg.
 *
 * Usage:
 *   node scripts/media/compose-social-preview.mjs \
 *     [--emblem /tmp/open-rattle-3d-emblem.png] \
 *     [--output assets/social-preview.png]
 */

import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');
const DEFAULT_EMBLEM = '/tmp/open-rattle-3d-emblem.png';
const DEFAULT_OUTPUT = path.join(REPO_ROOT, 'assets', 'social-preview.png');
const MAX_BYTES = 600 * 1024; // Keep well below GitHub's 1 MB social preview limit

function parseArgs(argv) {
  let emblem = DEFAULT_EMBLEM;
  let output = DEFAULT_OUTPUT;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--emblem' && argv[i + 1]) {
      emblem = argv[++i];
    } else if (arg === '--output' && argv[i + 1]) {
      output = argv[++i];
    }
  }
  return {
    emblem: path.resolve(emblem),
    output: path.resolve(output),
  };
}

function loadPlaywright() {
  const require = createRequire(import.meta.url);
  const candidates = ['playwright'];

  try {
    const globalRoot = execSync('npm root -g', { encoding: 'utf8' }).trim();
    if (globalRoot) {
      candidates.push(path.join(globalRoot, 'playwright'));
    }
  } catch {
    // Ignore global npm lookup errors
  }

  for (const mod of candidates) {
    try {
      return require(mod);
    } catch {
      // Try next candidate
    }
  }

  throw new Error(
    'Playwright not found. Install locally (`npm i -D playwright`) or globally (`npm i -g playwright`).'
  );
}

function buildHtml(emblemDataUrl) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }

  html, body {
    width: 1280px;
    height: 640px;
    overflow: hidden;
    background: #080c12;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", "Helvetica Neue", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
    text-rendering: geometricPrecision;
    color: #f0f6fc;
  }

  .canvas {
    position: relative;
    width: 1280px;
    height: 640px;
    background:
      radial-gradient(640px 560px at 78% 50%, rgba(16, 185, 129, 0.22) 0%, rgba(16, 185, 129, 0.08) 38%, rgba(8, 12, 18, 0) 72%),
      radial-gradient(520px 360px at 14% 0%, rgba(56, 139, 253, 0.10) 0%, rgba(8, 12, 18, 0) 68%),
      radial-gradient(420px 280px at 56% 100%, rgba(16, 185, 129, 0.06) 0%, rgba(8, 12, 18, 0) 70%),
      linear-gradient(155deg, #0b111a 0%, #080c12 48%, #070b10 100%);
  }

  /* Precision coordinate grid fading softly near edges */
  .grid {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(to right, rgba(148, 163, 184, 0.055) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(148, 163, 184, 0.055) 1px, transparent 1px);
    background-size: 32px 32px;
    background-position: -1px -1px;
    -webkit-mask-image: radial-gradient(ellipse 88% 82% at 54% 48%, rgba(0, 0, 0, 0.95) 0%, rgba(0, 0, 0, 0.35) 68%, rgba(0, 0, 0, 0) 100%);
    mask-image: radial-gradient(ellipse 88% 82% at 54% 48%, rgba(0, 0, 0, 0.95) 0%, rgba(0, 0, 0, 0.35) 68%, rgba(0, 0, 0, 0) 100%);
  }

  /* Ultra-thin architectural inset hairline frame */
  .frame {
    position: absolute;
    inset: 22px;
    border-radius: 16px;
    border: 1px solid rgba(148, 163, 184, 0.14);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);
    pointer-events: none;
  }

  /* Subtle corner registration ticks */
  .tick {
    position: absolute;
    width: 14px;
    height: 14px;
    border-color: rgba(52, 211, 153, 0.42);
    border-style: solid;
    border-width: 0;
  }
  .tick.tl { top: 21px; left: 21px; border-top-width: 1.5px; border-left-width: 1.5px; border-top-left-radius: 16px; }
  .tick.tr { top: 21px; right: 21px; border-top-width: 1.5px; border-right-width: 1.5px; border-top-right-radius: 16px; }
  .tick.bl { bottom: 21px; left: 21px; border-bottom-width: 1.5px; border-left-width: 1.5px; border-bottom-left-radius: 16px; }
  .tick.br { bottom: 21px; right: 21px; border-bottom-width: 1.5px; border-right-width: 1.5px; border-bottom-right-radius: 16px; }

  .layout {
    position: relative;
    z-index: 2;
    width: 100%;
    height: 100%;
    padding: 58px 56px 58px 66px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  /* Left editorial column (~60%) */
  .left {
    width: 688px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
  }

  .eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    padding: 7px 14px;
    border-radius: 999px;
    background: rgba(16, 185, 129, 0.085);
    border: 1px solid rgba(52, 211, 153, 0.28);
    font-family: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.085em;
    color: #9ff0cc;
    margin-bottom: 24px;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
  }

  .eyebrow-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #34d399;
    box-shadow: 0 0 10px rgba(52, 211, 153, 0.9);
  }

  .wordmark {
    font-size: 74px;
    font-weight: 800;
    line-height: 0.98;
    letter-spacing: -0.042em;
    background: linear-gradient(180deg, #ffffff 0%, #e6edf5 68%, #c9d5e4 100%);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    margin-bottom: 20px;
  }

  .headline {
    font-size: 26px;
    font-weight: 500;
    line-height: 1.3;
    letter-spacing: -0.022em;
    color: #b7c4d4;
    margin-bottom: 34px;
    max-width: 600px;
  }

  .headline strong {
    font-weight: 600;
    color: #eef4fb;
  }

  /* Compact high-contrast glass terminal proof pill */
  .terminal {
    width: 646px;
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(17, 25, 36, 0.92) 0%, rgba(12, 18, 26, 0.96) 100%);
    border: 1px solid rgba(148, 163, 184, 0.20);
    box-shadow:
      0 20px 44px rgba(0, 0, 0, 0.45),
      inset 0 1px 0 rgba(255, 255, 255, 0.07);
    overflow: hidden;
    margin-bottom: 34px;
  }

  .term-head {
    height: 32px;
    padding: 0 14px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: rgba(255, 255, 255, 0.022);
    border-bottom: 1px solid rgba(148, 163, 184, 0.11);
  }

  .dots {
    display: flex;
    gap: 6px;
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: rgba(148, 163, 184, 0.26);
  }
  .dot.red { background: rgba(248, 113, 113, 0.65); }
  .dot.amber { background: rgba(251, 191, 36, 0.55); }
  .dot.green { background: rgba(52, 211, 153, 0.65); }

  .term-title {
    font-family: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 11px;
    letter-spacing: 0.03em;
    color: #7c8b9e;
  }

  .term-body {
    padding: 6px 0;
    font-family: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }

  .term-row {
    display: flex;
    align-items: center;
    gap: 13px;
    padding: 12px 18px;
    font-size: 13.5px;
    line-height: 1.35;
  }

  .term-row + .term-row {
    border-top: 1px solid rgba(148, 163, 184, 0.085);
  }

  .gate-pill {
    flex: 0 0 92px;
    text-align: center;
    padding: 3.5px 0;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.01em;
  }

  .gate-pill.block {
    background: rgba(248, 113, 113, 0.11);
    border: 1px solid rgba(248, 113, 113, 0.26);
    color: #fca5a5;
  }

  .gate-pill.pass {
    background: rgba(52, 211, 153, 0.11);
    border: 1px solid rgba(52, 211, 153, 0.28);
    color: #6ee7b7;
  }

  .verdict {
    flex: 0 0 94px;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-weight: 700;
    font-size: 12px;
    letter-spacing: 0.03em;
  }
  .verdict svg {
    flex: 0 0 13px;
    width: 13px;
    height: 13px;
  }
  .verdict.block { color: #f87171; }
  .verdict.pass { color: #34d399; }

  .code {
    color: #e2eaf3;
    white-space: nowrap;
    letter-spacing: -0.01em;
  }

  .code .dim {
    color: #93a3b8;
  }

  .agents {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13.5px;
    font-weight: 500;
    color: #96a2b2;
    letter-spacing: -0.005em;
  }

  .agents .sep {
    color: rgba(148, 163, 184, 0.45);
  }

  .agents .plus {
    color: #c2cfde;
  }

  /* Right 3D showcase column (~40%) */
  .right {
    position: relative;
    width: 478px;
    height: 520px;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-right: -4px;
  }

  .halo {
    position: absolute;
    width: 430px;
    height: 430px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(16, 185, 129, 0.28) 0%, rgba(16, 185, 129, 0.09) 46%, rgba(16, 185, 129, 0) 74%);
    filter: blur(20px);
    z-index: 0;
  }

  .emblem {
    position: relative;
    z-index: 1;
    width: 512px;
    height: 512px;
    object-fit: contain;
    filter:
      drop-shadow(0 28px 46px rgba(0, 0, 0, 0.72))
      drop-shadow(0 0 36px rgba(16, 185, 129, 0.18));
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="grid"></div>
    <div class="frame"></div>
    <div class="tick tl"></div>
    <div class="tick tr"></div>
    <div class="tick bl"></div>
    <div class="tick br"></div>

    <div class="layout">
      <div class="left">
        <div class="eyebrow">
          <span class="eyebrow-dot"></span>
          <span>OPEN-SOURCE &middot; APACHE-2.0</span>
        </div>

        <div class="wordmark">open-rattle</div>

        <p class="headline">Stop AI agents from <strong>faking green tests.</strong></p>

        <div class="terminal">
          <div class="term-head">
            <div class="dots">
              <span class="dot red"></span>
              <span class="dot amber"></span>
              <span class="dot green"></span>
            </div>
            <div class="term-title">open-rattle &middot; hook gate</div>
          </div>
          <div class="term-body">
            <div class="term-row">
              <span class="gate-pill block">PreToolUse</span>
              <span class="verdict block">
                <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M3.5 3.5l7 7M10.5 3.5l-7 7"/></svg>
                BLOCKED
              </span>
              <span class="code">test.skip(<span class="dim">"rejects negative transfer"</span>)</span>
            </div>
            <div class="term-row">
              <span class="gate-pill pass">Stop gate</span>
              <span class="verdict pass">
                <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 7.4l3 3 6-6.4"/></svg>
                VERIFIED
              </span>
              <span class="code">node --test &nbsp;<span class="dim">4 passed, 0 skipped</span></span>
            </div>
          </div>
        </div>

        <div class="agents">
          <span>Claude Code</span><span class="sep">&middot;</span>
          <span>Codex</span><span class="sep">&middot;</span>
          <span>Cursor</span><span class="sep">&middot;</span>
          <span>Antigravity</span><span class="sep">&middot;</span>
          <span>Gemini CLI</span><span class="sep">&middot;</span>
          <span class="plus">Contract-first hooks</span>
        </div>
      </div>

      <div class="right">
        <div class="halo"></div>
        <img class="emblem" src="${emblemDataUrl}" alt="open-rattle 3D Proof Turnstile emblem" />
      </div>
    </div>
  </div>
</body>
</html>`;
}

function optimizePng(raw2xPath, outputPath) {
  // Primary: high-quality Lanczos downscale from 2560x1280 to exact 1280x640 RGB PNG
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-i',
      raw2xPath,
      '-vf',
      'scale=1280:640:flags=lanczos',
      '-compression_level',
      '9',
      '-pred',
      'mixed',
      '-pix_fmt',
      'rgb24',
      outputPath,
    ],
    { stdio: 'inherit' }
  );

  let size = fs.statSync(outputPath).size;
  if (size <= MAX_BYTES) {
    return { size, mode: 'rgb24-lanczos' };
  }

  // Fallback if size > 600 KB: high-quality 256-color palette PNG preserving crisp gradients
  const tmpOpt = path.join(os.tmpdir(), `open-rattle-og-opt-${process.pid}.png`);
  try {
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-loglevel',
        'error',
        '-i',
        raw2xPath,
        '-vf',
        'scale=1280:640:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=256:stats_mode=full[p];[s1][p]paletteuse=dither=sierra2_4a',
        '-compression_level',
        '9',
        tmpOpt,
      ],
      { stdio: 'inherit' }
    );
    const optSize = fs.statSync(tmpOpt).size;
    if (optSize < size) {
      fs.copyFileSync(tmpOpt, outputPath);
      size = optSize;
      return { size, mode: 'palette256-lanczos' };
    }
  } finally {
    if (fs.existsSync(tmpOpt)) fs.unlinkSync(tmpOpt);
  }

  return { size, mode: 'rgb24-lanczos' };
}

async function main() {
  const { emblem, output } = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(emblem)) {
    throw new Error(`3D emblem not found at ${emblem}. Run scripts/media/render-brand-3d.py first.`);
  }

  fs.mkdirSync(path.dirname(output), { recursive: true });
  const emblemB64 = fs.readFileSync(emblem).toString('base64');
  const html = buildHtml(`data:image/png;base64,${emblemB64}`);

  const { chromium } = loadPlaywright();
  const raw2xPath = path.join(os.tmpdir(), `open-rattle-og-2x-${process.pid}.png`);

  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 640 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: raw2xPath, type: 'png' });
  } finally {
    await browser.close();
  }

  try {
    const { size, mode } = optimizePng(raw2xPath, output);
    console.log(
      `[compose-social-preview] Wrote ${output} (1280x640, ${(size / 1024).toFixed(1)} KB, ${mode})`
    );
    if (size > MAX_BYTES) {
      throw new Error(`Output exceeds ${MAX_BYTES / 1024} KB target (${(size / 1024).toFixed(1)} KB)`);
    }
  } finally {
    if (fs.existsSync(raw2xPath)) fs.unlinkSync(raw2xPath);
  }
}

main().catch((err) => {
  console.error('[compose-social-preview] Failed:', err.message);
  process.exit(1);
});
