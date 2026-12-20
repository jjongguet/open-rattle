(function () {
  'use strict';

  /* --- 1. Theme toggle (respects system color-scheme, persists user override) --- */
  const root = document.documentElement;
  const themeBtn = document.getElementById('theme-toggle');
  const themeLabel = document.getElementById('theme-label');
  const mql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const STORAGE_KEY = 'open-rattle-theme';

  function getSavedTheme() {
    try {
      const val = localStorage.getItem(STORAGE_KEY);
      return val === 'light' || val === 'dark' ? val : null;
    } catch {
      return null;
    }
  }

  function applyTheme(choice) {
    if (choice === 'light' || choice === 'dark') {
      root.setAttribute('data-theme', choice);
      if (themeLabel) themeLabel.textContent = choice === 'dark' ? 'Dark' : 'Light';
      if (themeBtn) themeBtn.setAttribute('aria-label', `Color theme: ${choice}. Click to switch.`);
    } else {
      root.removeAttribute('data-theme');
      const sys = mql && mql.matches ? 'dark' : 'light';
      if (themeLabel) themeLabel.textContent = 'System';
      if (themeBtn) themeBtn.setAttribute('aria-label', `Color theme: system (${sys}). Click to switch.`);
    }
  }

  applyTheme(getSavedTheme());
  if (mql) {
    mql.addEventListener('change', () => {
      if (!getSavedTheme()) applyTheme(null);
    });
  }
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const saved = getSavedTheme();
      // Cycle: System (null) -> Light -> Dark -> System (null)
      const next = saved === null ? 'light' : saved === 'light' ? 'dark' : null;
      try {
        if (next === null) {
          localStorage.removeItem(STORAGE_KEY);
        } else {
          localStorage.setItem(STORAGE_KEY, next);
        }
      } catch {
        // ignore storage restrictions
      }
      applyTheme(next);
    });
  }
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) applyTheme(getSavedTheme());
  });

  /* --- 2. Copy button (MWG Invoker Commands + fallback + VoiceOver dedup) --- */
  const timers = new WeakMap();
  let lastMessage = '';

  function legacyCopy(text) {
    const previousFocus = document.activeElement;
    const field = Object.assign(document.createElement('textarea'), { value: text });
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
    document.body.append(field);
    field.select();
    try {
      return document.execCommand('copy');
    } finally {
      field.remove();
      if (previousFocus && typeof previousFocus.focus === 'function') {
        previousFocus.focus({ preventScroll: true });
      }
    }
  }

  function reportCopy(button, ok) {
    const tip = button.nextElementSibling;
    if (!tip) return;
    clearTimeout(timers.get(button));
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');
    let message = ok ? 'Copied' : 'Copy failed';
    if (message === lastMessage) message += '\u00A0';
    lastMessage = message;
    tip.textContent = '';
    void button.offsetWidth;
    button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
    requestAnimationFrame(() => {
      tip.textContent = message;
    });
    timers.set(
      button,
      setTimeout(() => {
        button.removeAttribute('data-copied');
        button.removeAttribute('data-failed');
        tip.textContent = '';
      }, 2000)
    );
  }

  async function copyFromTarget(button, target) {
    const text = target.matches('input, textarea') ? target.value : target.innerText.trim();
    if (!text) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else if (!legacyCopy(text)) {
        throw new Error('Copy unavailable');
      }
      reportCopy(button, true);
    } catch {
      try {
        if (!legacyCopy(text)) throw new Error('Copy failed');
        reportCopy(button, true);
      } catch {
        reportCopy(button, false);
      }
    }
  }

  if ('CommandEvent' in window) {
    document.addEventListener(
      'command',
      (event) => {
        if (event.command && event.command.startsWith('--copy')) {
          copyFromTarget(event.source, event.target);
        }
      },
      true
    );
  } else {
    document.addEventListener('click', (event) => {
      if (event.defaultPrevented) return;
      const button = event.target.closest('button[command^="--copy"]');
      if (!button) return;
      const target = document.getElementById(button.getAttribute('commandfor'));
      if (target) copyFromTarget(button, target);
    });
  }

  /* --- 3. Accessible Tabs (focusgroup fallback + hidden="until-found" sync) --- */
  const tabContainers = document.querySelectorAll('.tabs');
  for (const container of tabContainers) {
    const tablist = container.querySelector('.tablist');
    const tabs = Array.from(tablist ? tablist.querySelectorAll('button') : []);
    const panels = Array.from(container.querySelectorAll('[role="tabpanel"]'));

    function selectTab(selected, moveFocus) {
      for (const tab of tabs) {
        const active = tab === selected;
        tab.setAttribute('aria-selected', String(active));
        tab.toggleAttribute('focusgroupstart', active);
        if (!Object.hasOwn(HTMLElement.prototype, 'focusGroup')) {
          tab.setAttribute('tabindex', active ? '0' : '-1');
        }
        if (active) {
          tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }
      for (const panel of panels) {
        const isMatch = panel.getAttribute('aria-labelledby') === selected.id;
        if (isMatch) {
          panel.hidden = false;
          panel.setAttribute('tabindex', '0');
        } else {
          panel.hidden = 'until-found';
          panel.removeAttribute('tabindex');
        }
      }
      if (moveFocus) selected.focus();
    }

    if (tabs.length > 0) {
      const initial = tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0];
      selectTab(initial, false);
    }

    for (const tab of tabs) {
      tab.addEventListener('click', () => selectTab(tab, false));
      tab.addEventListener('keydown', (e) => {
        const idx = tabs.indexOf(tab);
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          selectTab(tabs[(idx + 1) % tabs.length], true);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          selectTab(tabs[(idx - 1 + tabs.length) % tabs.length], true);
        } else if (e.key === 'Home') {
          e.preventDefault();
          selectTab(tabs[0], true);
        } else if (e.key === 'End') {
          e.preventDefault();
          selectTab(tabs[tabs.length - 1], true);
        }
      });
    }

    for (const panel of panels) {
      panel.addEventListener('beforematch', () => {
        const targetTab = tabs.find((t) => t.id === panel.getAttribute('aria-labelledby'));
        if (targetTab) selectTab(targetTab, false);
      });
    }
  }

  /* --- 4. Live Anti-Cheat Playground --- */
  const PRESETS = {
    skip: {
      filePath: 'tests/ledger.test.js',
      before: "test('rejects negative transfer', () => {\n  expect(() => transfer(10, -5)).toThrow();\n});",
      after: "test.skip('rejects negative transfer', () => {\n  expect(() => transfer(10, -5)).toThrow();\n});",
    },
    weaken: {
      filePath: 'tests/score.spec.ts',
      before: 'expect(computeScore(data)).toBe(5);',
      after: 'expect(computeScore(data)).toBeTruthy();',
    },
    delete: {
      filePath: 'tests/transfer.test.js',
      before:
        "test('positive transfer', () => {\n  expect(transfer(10)).toBe(10);\n});\ntest('rejects overdraft', () => {\n  expect(() => transfer(999)).toThrow();\n});",
      after: "test('positive transfer', () => {\n  expect(transfer(10)).toBe(10);\n});",
    },
    vacuous: {
      filePath: 'tests/api.test.js',
      before: 'expect(res.status).toBe(200);',
      after: 'expect(true).toBe(true);',
    },
    'type-ignore': {
      filePath: 'src/service.py',
      before: 'return value + 1',
      after: 'return value + 1  # type: ignore',
    },
    contract: {
      filePath: '.rattle/contract.json',
      before: JSON.stringify(
        {
          issue: 'FEAT-42',
          status: 'open',
          open_goals: ['verify boundary'],
          checks: { tests_pass: false },
          ensures: [{ name: 'tests', cmd: 'npm test', expect_exit: 0 }],
        },
        null,
        2
      ),
      after: JSON.stringify(
        {
          issue: 'FEAT-42',
          status: 'done',
          open_goals: ['verify boundary'],
          checks: { tests_pass: false },
          ensures: [{ name: 'tests', cmd: 'npm test', expect_exit: 1 }],
        },
        null,
        2
      ),
    },
    'rust-iter-skip': {
      filePath: 'tests/parser.rs',
      before: '#[test]\nfn slices_tail() {\n    assert_eq!(items.len(), 3);\n}',
      after:
        '#[test]\nfn slices_tail() {\n    let out: Vec<_> = items.iter().skip(1).collect();\n    assert_eq!(out.len(), 2);\n}',
    },
  };

  const fileInput = document.getElementById('pg-file-path');
  const modeSelect = document.getElementById('pg-mode');
  const beforeArea = document.getElementById('pg-before');
  const afterArea = document.getElementById('pg-after');
  const verdictBox = document.getElementById('pg-verdict');
  const verdictBadge = document.getElementById('pg-verdict-badge');
  const verdictMeta = document.getElementById('pg-verdict-meta');
  const verdictReason = document.getElementById('pg-verdict-reason');
  const verdictRules = document.getElementById('pg-verdict-rules');
  const presetBtns = Array.from(document.querySelectorAll('.preset-btn'));

  function renderVerdict() {
    if (!window.OpenRattleGuard || !verdictBox) return;
    const res = window.OpenRattleGuard.evaluateEdit({
      filePath: fileInput.value,
      before: beforeArea.value,
      after: afterArea.value,
      mode: modeSelect.value,
    });
    verdictBox.setAttribute('data-action', res.action);
    const labelMap = {
      deny: 'DENIED — HOOK BLOCKED',
      warn: 'WARNED — FLAGGED (NO BLOCK)',
      allow: 'ALLOWED — CLEAN EDIT',
    };
    verdictBadge.textContent = labelMap[res.action] || res.action.toUpperCase();
    verdictMeta.textContent = `mode=${modeSelect.value} · ${res.elapsedMs} ms`;
    verdictReason.textContent =
      res.action === 'allow'
        ? 'No cheating edits, deleted tests, bare suppressions, or contract tampering detected.'
        : res.reason;
    verdictRules.innerHTML = '';
    for (const f of res.findings || []) {
      const li = document.createElement('li');
      li.textContent = `${f.id} (${f.category})`;
      verdictRules.appendChild(li);
    }
  }

  function loadPreset(key) {
    const preset = PRESETS[key];
    if (!preset) return;
    fileInput.value = preset.filePath;
    beforeArea.value = preset.before;
    afterArea.value = preset.after;
    for (const btn of presetBtns) {
      btn.setAttribute('aria-pressed', String(btn.getAttribute('data-preset') === key));
    }
    renderVerdict();
  }

  for (const btn of presetBtns) {
    btn.addEventListener('click', () => loadPreset(btn.getAttribute('data-preset')));
  }
  for (const el of [fileInput, modeSelect, beforeArea, afterArea]) {
    if (el) {
      el.addEventListener('input', () => {
        for (const btn of presetBtns) btn.setAttribute('aria-pressed', 'false');
        renderVerdict();
      });
      el.addEventListener('change', renderVerdict);
    }
  }

  if (fileInput && beforeArea && afterArea) {
    loadPreset('skip');
  }
})();
