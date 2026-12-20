'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const {
  evaluatePrGovernance,
  extractWorkflowRunPrCandidate,
  resolvePullRequest,
} = require(path.join(ROOT, 'scripts', 'pr-governance.js'));
const {
  sanitizeDiscordText,
  buildEventEmbed,
  buildWebhookPayload,
  sendWebhook,
} = require(path.join(ROOT, 'scripts', 'discord-notify.js'));

const HEAD_SHA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const STALE_SHA = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

test('evaluatePrGovernance auto-approves owner internal PRs and blocks external/fork PRs', () => {
  const ownerInternal = evaluatePrGovernance({
    owner: 'jjongguet',
    repo: 'open-rattle',
    prAuthor: 'jjongguet',
    headRepoFullName: 'jjongguet/open-rattle',
    headSha: HEAD_SHA,
    reviews: [],
  });
  assert.equal(ownerInternal.approved, true);
  assert.equal(ownerInternal.state, 'success');
  assert.equal(ownerInternal.reason, 'owner_pr');
  assert.equal(ownerInternal.notifyExternal, false);

  // Case-insensitive owner login + repo matching
  const ownerCase = evaluatePrGovernance({
    owner: 'jjongguet',
    repo: 'open-rattle',
    prAuthor: 'Jjongguet',
    headRepoFullName: 'Jjongguet/Open-Rattle',
    headSha: HEAD_SHA,
    reviews: [],
  });
  assert.equal(ownerCase.approved, true);
  assert.equal(ownerCase.state, 'success');

  // Fork PR even if authored by owner must require explicit approval
  const ownerFork = evaluatePrGovernance({
    owner: 'jjongguet',
    repo: 'open-rattle',
    prAuthor: 'jjongguet',
    headRepoFullName: 'other-org/open-rattle',
    headSha: HEAD_SHA,
    reviews: [],
  });
  assert.equal(ownerFork.approved, false);
  assert.equal(ownerFork.state, 'failure');
  assert.equal(ownerFork.notifyExternal, true);

  // External PR with no reviews
  const externalNoReview = evaluatePrGovernance({
    owner: 'jjongguet',
    repo: 'open-rattle',
    prAuthor: 'contributor1',
    headRepoFullName: 'contributor1/open-rattle',
    headSha: HEAD_SHA,
    reviews: [],
  });
  assert.equal(externalNoReview.approved, false);
  assert.equal(externalNoReview.state, 'failure');
  assert.equal(externalNoReview.reason, 'awaiting_owner_approval');
  assert.equal(externalNoReview.notifyExternal, true);

  // Non-owner approval is ignored
  const nonOwnerApproval = evaluatePrGovernance({
    owner: 'jjongguet',
    repo: 'open-rattle',
    prAuthor: 'contributor1',
    headRepoFullName: 'contributor1/open-rattle',
    headSha: HEAD_SHA,
    reviews: [
      { id: 1, user: { login: 'contributor2' }, commit_id: HEAD_SHA, state: 'APPROVED', submitted_at: '2026-12-20T12:00:00Z' },
    ],
  });
  assert.equal(nonOwnerApproval.approved, false);
  assert.equal(nonOwnerApproval.state, 'failure');

  // Stale commit SHA approval is rejected
  const staleApproval = evaluatePrGovernance({
    owner: 'jjongguet',
    repo: 'open-rattle',
    prAuthor: 'contributor1',
    headRepoFullName: 'contributor1/open-rattle',
    headSha: HEAD_SHA,
    reviews: [
      { id: 2, user: { login: 'jjongguet' }, commit_id: STALE_SHA, state: 'APPROVED', submitted_at: '2026-12-20T12:00:00Z' },
    ],
  });
  assert.equal(staleApproval.approved, false);
  assert.equal(staleApproval.state, 'failure');

  // Current HEAD approval by owner passes
  const approved = evaluatePrGovernance({
    owner: 'jjongguet',
    repo: 'open-rattle',
    prAuthor: 'contributor1',
    headRepoFullName: 'contributor1/open-rattle',
    headSha: HEAD_SHA,
    reviews: [
      { id: 3, user: { login: 'jjongguet' }, commit_id: HEAD_SHA, state: 'APPROVED', submitted_at: '2026-12-20T12:05:00Z' },
    ],
  });
  assert.equal(approved.approved, true);
  assert.equal(approved.state, 'success');
  assert.equal(approved.reason, 'owner_approved');
  assert.equal(approved.notifyExternal, false);

  // Subsequent CHANGES_REQUESTED or DISMISSED flips back to failure
  for (const revokeState of ['CHANGES_REQUESTED', 'DISMISSED']) {
    const revoked = evaluatePrGovernance({
      owner: 'jjongguet',
      repo: 'open-rattle',
      prAuthor: 'contributor1',
      headRepoFullName: 'contributor1/open-rattle',
      headSha: HEAD_SHA,
      reviews: [
        { id: 4, user: { login: 'jjongguet' }, commit_id: HEAD_SHA, state: 'APPROVED', submitted_at: '2026-12-20T12:05:00Z' },
        { id: 5, user: { login: 'jjongguet' }, commit_id: HEAD_SHA, state: revokeState, submitted_at: '2026-12-20T12:06:00Z' },
      ],
    });
    assert.equal(revoked.approved, false);
    assert.equal(revoked.state, 'failure');
    assert.equal(revoked.reason, `owner_${revokeState.toLowerCase()}`);
  }

  // CHANGES_REQUESTED followed by later APPROVED passes
  const reApproved = evaluatePrGovernance({
    owner: 'jjongguet',
    repo: 'open-rattle',
    prAuthor: 'contributor1',
    headRepoFullName: 'contributor1/open-rattle',
    headSha: HEAD_SHA,
    reviews: [
      { id: 6, user: { login: 'jjongguet' }, commit_id: HEAD_SHA, state: 'CHANGES_REQUESTED', submitted_at: '2026-12-20T12:05:00Z' },
      { id: 7, user: { login: 'jjongguet' }, commit_id: HEAD_SHA, state: 'APPROVED', submitted_at: '2026-12-20T12:07:00Z' },
    ],
  });
  assert.equal(reApproved.approved, true);
  assert.equal(reApproved.state, 'success');

  // COMMENTED review after APPROVED preserves approval
  const commentedAfter = evaluatePrGovernance({
    owner: 'jjongguet',
    repo: 'open-rattle',
    prAuthor: 'contributor1',
    headRepoFullName: 'contributor1/open-rattle',
    headSha: HEAD_SHA,
    reviews: [
      { id: 8, user: { login: 'jjongguet' }, commit_id: HEAD_SHA, state: 'APPROVED', submitted_at: '2026-12-20T12:05:00Z' },
      { id: 9, user: { login: 'jjongguet' }, commit_id: HEAD_SHA, state: 'COMMENTED', submitted_at: '2026-12-20T12:08:00Z' },
    ],
  });
  assert.equal(commentedAfter.approved, true);
  assert.equal(commentedAfter.state, 'success');
});

test('discord-notify sanitizes mentions, maps all event embeds, filters noise, and fails open', async () => {
  const sanitized = sanitizeDiscordText('Ping @everyone @here <@12345> @alice\x00', 200);
  assert.equal(sanitized.includes('@everyone'), false);
  assert.equal(sanitized.includes('@here'), false);
  assert.equal(sanitized.includes('<@12345>'), false);
  assert.equal(sanitized.includes('@alice'), false);

  const truncated = sanitizeDiscordText('a'.repeat(50), 20);
  assert.equal(truncated.length, 20);
  assert.equal(truncated.endsWith('...'), true);

  // External PR review embed (respects optional ownerLogin)
  const extEmbed = buildEventEmbed('external_pr_review', {
    action: 'opened',
    pull_request: {
      number: 42,
      title: 'Add feature',
      html_url: 'https://github.com/jjongguet/open-rattle/pull/42',
      user: { login: 'alice' },
      head: { ref: 'feat', repo: { full_name: 'alice/open-rattle' } },
    },
  });
  assert.match(extEmbed.title, /External PR needs @\u200bjjongguet approval: #42/);
  assert.equal(extEmbed.footer.text, 'open-rattle · #product-logs-open-rattle');
  assert.deepEqual(buildWebhookPayload(extEmbed).allowed_mentions, { parse: [] });

  const customOwnerEmbed = buildEventEmbed(
    'external_pr_review',
    {
      action: 'opened',
      pull_request: {
        number: 43,
        title: 'Custom owner',
        user: { login: 'alice' },
        head: { ref: 'feat', repo: { full_name: 'alice/repo' } },
      },
    },
    'acme/repo',
    { ownerLogin: 'octocat' }
  );
  assert.match(customOwnerEmbed.title, /External PR needs @\u200boctocat approval: #43/);

  // External PR approved embed
  const okEmbed = buildEventEmbed('external_pr_approved', {
    pull_request: { number: 42, title: 'Add feature', user: { login: 'alice' }, head: { repo: { full_name: 'alice/open-rattle' } } },
    review: { user: { login: 'jjongguet' } },
  });
  assert.match(okEmbed.title, /approved/);

  const customOkEmbed = buildEventEmbed(
    'external_pr_approved',
    {
      pull_request: { number: 43, title: 'Custom owner', user: { login: 'alice' }, head: { repo: { full_name: 'alice/repo' } } },
    },
    'acme/repo',
    { ownerLogin: 'octocat' }
  );
  assert.match(customOkEmbed.title, /approved by @\u200boctocat: #43/);
  assert.equal(customOkEmbed.fields.find((f) => f.name === 'Approved By').value, 'octocat');

  // Merged PR emits embed; closed-unmerged and dead pull_request_target return null
  const mergedEmbed = buildEventEmbed('pull_request', {
    action: 'closed',
    pull_request: { number: 11, merged: true, title: 'Ship', user: { login: 'jjongguet' }, merge_commit_sha: '1234567890', changed_files: 2, additions: 10, deletions: 1 },
  });
  assert.match(mergedEmbed.title, /PR #11 merged/);
  assert.equal(buildEventEmbed('pull_request', { action: 'closed', pull_request: { merged: false } }), null);
  assert.equal(
    buildEventEmbed('pull_request_target', {
      action: 'closed',
      pull_request: { number: 11, merged: true, title: 'Ship' },
    }),
    null
  );

  // Push to main emits embed (with PR number parsed when squashed); non-main push returns null
  const pushPr = buildEventEmbed('push', {
    ref: 'refs/heads/main',
    sender: { login: 'jjongguet' },
    head_commit: {
      id: '1234567890abcdef',
      message: 'docs: update threat model (#12)\n\nbody',
      url: 'https://github.com/jjongguet/open-rattle/commit/1234567890abcdef',
    },
    commits: [{ id: '1234567890abcdef' }],
  });
  assert.equal(pushPr.title, 'PR #12 merged to main');
  assert.equal(buildEventEmbed('push', { ref: 'refs/heads/feature', head_commit: { id: 'abc', message: 'wip' } }), null);

  // workflow_run candidate extraction handles internal PR and fork PR fallback
  assert.deepEqual(
    extractWorkflowRunPrCandidate({
      workflow_run: { event: 'pull_request', head_sha: HEAD_SHA, pull_requests: [{ number: 12 }] },
    }),
    { prNumber: 12, headSha: HEAD_SHA }
  );
  assert.deepEqual(
    extractWorkflowRunPrCandidate({
      workflow_run: { event: 'pull_request', head_sha: HEAD_SHA, pull_requests: [] },
    }),
    { prNumber: null, headSha: HEAD_SHA }
  );
  assert.equal(
    extractWorkflowRunPrCandidate({
      workflow_run: { event: 'push', head_sha: HEAD_SHA, pull_requests: [] },
    }),
    null
  );

  // Issue opened emits embed; closed returns null
  const issueEmbed = buildEventEmbed('issues', {
    action: 'opened',
    issue: { number: 7, title: 'Bug', body: 'Details', user: { login: 'bob' }, labels: [{ name: 'bug' }] },
  });
  assert.match(issueEmbed.title, /New issue #7/);
  assert.equal(buildEventEmbed('issues', { action: 'closed', issue: { number: 7 } }), null);

  // Release published emits embed
  const relEmbed = buildEventEmbed('release', {
    action: 'published',
    release: { tag_name: 'v0.2.2', name: 'v0.2.2', author: { login: 'jjongguet' } },
  });
  assert.match(relEmbed.title, /Release published: v0\.2\.2/);

  // Workflow failure on main emits embed; passing or feature-branch PR returns null
  const wfFail = buildEventEmbed('workflow_run', {
    action: 'completed',
    workflow_run: { name: 'CI', conclusion: 'failure', head_branch: 'main', event: 'push', head_sha: 'abcdef123456' },
  });
  assert.match(wfFail.title, /Workflow failed: CI/);
  assert.equal(
    buildEventEmbed('workflow_run', {
      action: 'completed',
      workflow_run: { name: 'CI', conclusion: 'success', head_branch: 'main', event: 'push' },
    }),
    null
  );
  assert.equal(
    buildEventEmbed('workflow_run', {
      action: 'completed',
      workflow_run: { name: 'CI', conclusion: 'failure', head_branch: 'feat/test', event: 'pull_request' },
    }),
    null
  );

  // Fail-open when webhook URL missing or invalid
  const skipped = await sendWebhook('', { content: 'test' });
  assert.equal(skipped.ok, false);
  assert.equal(skipped.skipped, true);

  // Mock fetch HTTP error returns ok: false without throwing
  const failRes = await sendWebhook(
    'https://discord.com/api/webhooks/123456/fake-token',
    { content: 'test' },
    { fetchImpl: async () => ({ ok: false, status: 500 }) }
  );
  assert.equal(failRes.ok, false);
  assert.equal(failRes.status, 500);
});

test('resolvePullRequest paginates open PR lookup and ignores dead pull_request_target events', async () => {
  const seenUrls = [];
  const page1 = Array.from({ length: 100 }, (_, i) => ({
    number: i + 1,
    head: { sha: `sha-${i + 1}` },
  }));
  const page2 = [
    { number: 101, head: { sha: HEAD_SHA } },
  ];
  const fetchImpl = async (url) => {
    seenUrls.push(url);
    const page = new URL(url).searchParams.get('page');
    const body = page === '1' ? page1 : page === '2' ? page2 : [];
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify(body),
    };
  };

  const found = await resolvePullRequest(
    'https://api.github.com',
    'jjongguet/open-rattle',
    'workflow_run',
    { workflow_run: { event: 'pull_request', head_sha: HEAD_SHA, pull_requests: [] } },
    'fake-token',
    { fetchImpl }
  );
  assert.equal(found.number, 101);
  assert.equal(seenUrls.length, 2);
  assert.match(seenUrls[0], /page=1$/);
  assert.match(seenUrls[1], /page=2$/);

  const ignored = await resolvePullRequest(
    'https://api.github.com',
    'jjongguet/open-rattle',
    'pull_request_target',
    { pull_request: { number: 5, head: { sha: HEAD_SHA } } },
    'fake-token',
    { fetchImpl }
  );
  assert.equal(ignored, null);
});

test('governance and Discord alert workflows parse cleanly and never check out untrusted PR head', () => {
  for (const wf of ['pr-governance.yml', 'discord-alerts.yml']) {
    const full = path.join(ROOT, '.github', 'workflows', wf);
    assert.equal(fs.existsSync(full), true, `missing workflow ${wf}`);
    const raw = fs.readFileSync(full, 'utf8');
    assert.equal(/pull_request_target/i.test(raw), false, `${wf} must not use restricted pull_request_target trigger`);
    assert.equal(/ref:\s*\$\{\{\s*github\.event\.pull_request\.head/i.test(raw), false, `${wf} must never check out PR head`);
    assert.equal(/\$\{\{\s*github\.event\.pull_request\.title/i.test(raw), false, `${wf} must not interpolate PR title into shell`);

    const pyCheck = spawnSync(
      'python3',
      ['-c', 'import yaml, sys; data = yaml.safe_load(open(sys.argv[1], encoding="utf-8")); assert isinstance(data, dict) and "jobs" in data', full],
      { encoding: 'utf8', timeout: 10000 }
    );
    if (pyCheck.status !== 0 && !/No module named ['"]yaml['"]/.test(pyCheck.stderr || '')) {
      assert.fail(`${wf} YAML parse failed: ${pyCheck.stderr || pyCheck.stdout}`);
    }
  }
});
