import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import openRattleExtension, {
  completeOpenRattleArgs,
  resolveSessionMode,
  parseOpenRattleCommand,
} from '../index.js';

function makeTempDir(prefix = 'open-rattle-pi-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanupTempDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

async function withEnv(overrides, fn) {
  const saved = {};
  for (const key of Object.keys(overrides)) {
    saved[key] = process.env[key];
    if (overrides[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = overrides[key];
    }
  }
  try {
    return await fn();
  } finally {
    for (const key of Object.keys(saved)) {
      if (saved[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = saved[key];
      }
    }
  }
}

function createFakePi() {
  const commands = new Map();
  const handlers = new Map();
  const appendedEntries = [];
  const sentMessages = [];

  return {
    commands,
    handlers,
    appendedEntries,
    sentMessages,
    registerCommand(name, def) {
      commands.set(name, def);
    },
    on(event, fn) {
      handlers.set(event, fn);
    },
    appendEntry(customType, data) {
      appendedEntries.push({ type: 'custom', customType, data });
    },
    sendUserMessage(msg) {
      sentMessages.push(msg);
    },
  };
}

function createFakeCtx(entries = [], cwd = process.cwd()) {
  const statuses = [];
  const notifications = [];
  return {
    cwd,
    statuses,
    notifications,
    sessionManager: {
      getBranch: () => entries,
      getEntries: () => entries,
    },
    ui: {
      setStatus: (key, val) => statuses.push({ key, val }),
      notify: (msg, level) => notifications.push({ msg, level }),
    },
  };
}

test('completeOpenRattleArgs completes top-level and default subcommands', () => {
  assert.deepEqual(completeOpenRattleArgs(''), ['off', 'lite', 'full', 'strict', 'status', 'default']);
  assert.deepEqual(completeOpenRattleArgs('st'), ['strict', 'status']);
  assert.deepEqual(completeOpenRattleArgs('default '), ['off', 'lite', 'full', 'strict']);
  assert.deepEqual(completeOpenRattleArgs('default l'), ['lite']);
  assert.deepEqual(completeOpenRattleArgs('default lite extra'), []);
  assert.deepEqual(completeOpenRattleArgs('strict '), []);
});

test('resolveSessionMode prefers latest custom entry and falls back cleanly', () => {
  const entries = [
    { type: 'custom', customType: 'open-rattle-mode', data: { mode: 'lite' } },
    { type: 'custom', customType: 'other-entry', data: { mode: 'off' } },
    { type: 'custom', customType: 'open-rattle-mode', data: { mode: 'strict' } },
  ];
  assert.equal(resolveSessionMode(entries, 'full'), 'strict');
  assert.equal(resolveSessionMode([], 'lite'), 'lite');
});

test('parseOpenRattleCommand handles bare, status, mode, default, and invalid args', () => {
  assert.deepEqual(parseOpenRattleCommand(''), { action: 'toggle' });
  assert.deepEqual(parseOpenRattleCommand('status'), { action: 'status' });
  assert.deepEqual(parseOpenRattleCommand('strict'), { action: 'set', mode: 'strict' });
  assert.deepEqual(parseOpenRattleCommand('off'), { action: 'set', mode: 'off' });
  assert.deepEqual(parseOpenRattleCommand('default lite'), { action: 'default', mode: 'lite' });
  assert.equal(parseOpenRattleCommand('default bogus').action, 'error');
  assert.equal(parseOpenRattleCommand('unknown').action, 'error');
  assert.equal(parseOpenRattleCommand('lite extra').action, 'error');
});

test('openRattleExtension registers /open-rattle and 5 skill aliases with expandPromptTemplates: true', async () => {
  const dir = makeTempDir();
  try {
    await withEnv(
      { XDG_CONFIG_HOME: path.join(dir, 'xdg-cfg'), OPEN_RATTLE_DEFAULT_MODE: 'full' },
      async () => {
        const pi = createFakePi();
        openRattleExtension(pi);

        assert.equal(pi.commands.has('open-rattle'), true);
        const aliases = [
          'open-rattle-spec',
          'open-rattle-verify',
          'open-rattle-audit',
          'open-rattle-axioms',
          'open-rattle-help',
        ];
        for (const name of aliases) {
          assert.equal(pi.commands.has(name), true, `missing alias command ${name}`);
          assert.equal(pi.commands.get(name).expandPromptTemplates, true);
        }

        const ctx = createFakeCtx([], dir);
        await pi.commands.get('open-rattle-spec').handler('payment parser', ctx);
        assert.equal(pi.sentMessages.length, 1);
        assert.match(pi.sentMessages[0], /Target: payment parser/);
      }
    );
  } finally {
    cleanupTempDir(dir);
  }
});

test('input deactivation, session restore across lifecycle events, and before_agent_start injection/clearing', async () => {
  const dir = makeTempDir();
  try {
    await withEnv(
      {
        XDG_CONFIG_HOME: path.join(dir, 'xdg-cfg'),
        OPEN_RATTLE_DEFAULT_MODE: 'full',
        OPEN_RATTLE_QUIET_STARTUP: 'false',
        OPEN_RATTLE_HIDE_STATUS: 'false',
      },
      async () => {
        const pi = createFakePi();
        openRattleExtension(pi);

        // Session restore across all 4 lifecycle events
        for (const [eventName, mode] of [
          ['session_start', 'strict'],
          ['session_tree', 'lite'],
          ['session_switch', 'full'],
          ['session_branch', 'off'],
        ]) {
          const entries = [{ type: 'custom', customType: 'open-rattle-mode', data: { mode } }];
          const ctx = createFakeCtx(entries, dir);
          await pi.handlers.get(eventName)({}, ctx);
          const lastStatus = ctx.statuses[ctx.statuses.length - 1];
          assert.equal(lastStatus.key, 'open-rattle');
          if (mode === 'off') {
            assert.equal(lastStatus.val, undefined);
          } else {
            assert.equal(lastStatus.val, `○ rattle:${mode}`);
          }
        }

        // before_agent_start injects ruleset when active
        const strictEntries = [{ type: 'custom', customType: 'open-rattle-mode', data: { mode: 'strict' } }];
        const activeCtx = createFakeCtx(strictEntries, dir);
        const injected = await pi.handlers.get('before_agent_start')(
          { systemPrompt: 'BASE PROMPT' },
          activeCtx
        );
        assert.match(injected.systemPrompt, /BASE PROMPT/);
        assert.match(injected.systemPrompt, /<!-- open-rattle:start -->/);
        assert.match(injected.systemPrompt, /OPEN-RATTLE MODE ACTIVE — level: strict/);
        assert.match(injected.systemPrompt, /<!-- open-rattle:end -->/);

        // before_agent_start strips stale injected section when mode is off
        const offEntries = [{ type: 'custom', customType: 'open-rattle-mode', data: { mode: 'off' } }];
        const offCtx = createFakeCtx(offEntries, dir);
        const cleared = await pi.handlers.get('before_agent_start')(
          { systemPrompt: injected.systemPrompt },
          offCtx
        );
        assert.equal(cleared.systemPrompt, 'BASE PROMPT');

        // Standalone deactivation via input event persists off
        const ctxActive = createFakeCtx(strictEntries, dir);
        await pi.handlers.get('session_start')({}, ctxActive);
        const beforeLen = pi.appendedEntries.length;
        await pi.handlers.get('input')({ text: 'stop open-rattle' }, ctxActive);
        assert.equal(pi.appendedEntries.length, beforeLen + 1);
        assert.deepEqual(pi.appendedEntries[pi.appendedEntries.length - 1].data, { mode: 'off' });
        assert.equal(ctxActive.statuses[ctxActive.statuses.length - 1].val, undefined);
      }
    );
  } finally {
    cleanupTempDir(dir);
  }
});
