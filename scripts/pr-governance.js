#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { buildEventEmbed, buildWebhookPayload, sendWebhook } = require('./discord-notify');

const STATUS_CONTEXT = 'owner-approval-gate';
const MAX_REVIEW_PAGES = 20;
const MAX_PR_PAGES = 10;

function evaluatePrGovernance({ owner, repo, prAuthor, headRepoFullName, headSha, reviews }) {
  const ownerRaw = String(owner || '').trim();
  const ownerLower = ownerRaw.toLowerCase();
  const expectedRepo = `${ownerLower}/${String(repo || '').trim().toLowerCase()}`;
  const authorLower = String(prAuthor || '').trim().toLowerCase();
  const headLower = String(headRepoFullName || '').trim().toLowerCase();

  // Rule 1: Internal PR authored by the owner from the base repo itself -> auto-pass
  if (ownerLower && authorLower === ownerLower && headLower === expectedRepo) {
    return {
      approved: true,
      state: 'success',
      reason: 'owner_pr',
      description: `Owner-authored internal PR (@${ownerRaw}) — auto-approved`,
      notifyExternal: false,
    };
  }

  // Rule 2: Everyone else (forks, collaborators, bots, external contributors)
  // requires explicit @owner APPROVED review on the exact current headSha.
  const list = Array.isArray(reviews) ? reviews : [];
  const relevant = list
    .filter((r) => {
      if (!r || typeof r !== 'object') return false;
      const login = r.user && typeof r.user.login === 'string' ? r.user.login.trim().toLowerCase() : '';
      if (login !== ownerLower) return false;
      if (r.commit_id !== headSha) return false;
      const st = String(r.state || '').trim().toUpperCase();
      return st === 'APPROVED' || st === 'CHANGES_REQUESTED' || st === 'DISMISSED';
    })
    .sort((a, b) => {
      const ta = Date.parse(a.submitted_at || '') || 0;
      const tb = Date.parse(b.submitted_at || '') || 0;
      if (ta !== tb) return ta - tb;
      return (Number(a.id) || 0) - (Number(b.id) || 0);
    });

  const latest = relevant.length > 0 ? relevant[relevant.length - 1] : null;
  const latestState = latest ? String(latest.state || '').trim().toUpperCase() : '';

  if (latestState === 'APPROVED') {
    return {
      approved: true,
      state: 'success',
      reason: 'owner_approved',
      description: `Approved by @${ownerRaw} on current HEAD`,
      notifyExternal: false,
    };
  }

  const reason = latestState ? `owner_${latestState.toLowerCase()}` : 'awaiting_owner_approval';
  return {
    approved: false,
    state: 'failure',
    reason,
    description: `External PR requires explicit @${ownerRaw} approval on current HEAD`,
    notifyExternal: true,
  };
}

function extractWorkflowRunPrCandidate(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const run = payload.workflow_run;
  if (!run || typeof run !== 'object') return null;
  if (String(run.event || '') !== 'pull_request') return null;
  const headSha = typeof run.head_sha === 'string' && run.head_sha.trim() ? run.head_sha.trim() : null;
  const prs = Array.isArray(run.pull_requests) ? run.pull_requests : [];
  const prNumber = prs.length > 0 && prs[0] && prs[0].number != null ? Number(prs[0].number) : null;
  if (!prNumber && !headSha) return null;
  return { prNumber: Number.isInteger(prNumber) && prNumber > 0 ? prNumber : null, headSha };
}

async function githubJson(url, token, { method = 'GET', body = null, fetchImpl = globalThis.fetch } = {}) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'open-rattle-pr-governance/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== null) headers['Content-Type'] = 'application/json';
  const res = await fetchImpl(url, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const snippet = (await res.text().catch(() => '')).slice(0, 200);
    throw new Error(`GitHub API ${method} ${url} returned HTTP ${res.status}: ${snippet}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : {};
}

async function fetchAllReviews(apiBase, fullRepo, prNumber, token) {
  const reviews = [];
  for (let page = 1; page <= MAX_REVIEW_PAGES; page += 1) {
    const url = `${apiBase}/repos/${fullRepo}/pulls/${prNumber}/reviews?per_page=100&page=${page}`;
    const batch = await githubJson(url, token);
    if (!Array.isArray(batch) || batch.length === 0) break;
    reviews.push(...batch);
    if (batch.length < 100) break;
  }
  return reviews;
}

async function resolvePullRequest(apiBase, fullRepo, eventName, payload, token, { fetchImpl = globalThis.fetch } = {}) {
  if (eventName === 'pull_request_review') {
    const pr = payload.pull_request;
    if (!pr || pr.number == null || !pr.head || !pr.head.sha) return null;
    return pr;
  }

  if (eventName === 'workflow_run') {
    const candidate = extractWorkflowRunPrCandidate(payload);
    if (!candidate) return null;

    const prNumber = candidate.prNumber;
    if (!prNumber && candidate.headSha) {
      // Fork PRs often have empty workflow_run.pull_requests; resolve by matching open PR head SHA across pages.
      for (let page = 1; page <= MAX_PR_PAGES; page += 1) {
        const openPrs = await githubJson(
          `${apiBase}/repos/${fullRepo}/pulls?state=open&per_page=100&page=${page}`,
          token,
          { fetchImpl }
        );
        if (!Array.isArray(openPrs) || openPrs.length === 0) break;
        const match = openPrs.find((p) => p && p.head && p.head.sha === candidate.headSha);
        if (match && match.number != null) {
          return match;
        }
        if (openPrs.length < 100) break;
      }
      return null;
    }

    if (prNumber) {
      return githubJson(`${apiBase}/repos/${fullRepo}/pulls/${prNumber}`, token, { fetchImpl });
    }
  }

  return null;
}

async function main() {
  const eventName = process.env.GITHUB_EVENT_NAME || '';
  const eventPath = process.env.GITHUB_EVENT_PATH || '';
  const token = process.env.GITHUB_TOKEN || '';
  const fullRepo = process.env.GITHUB_REPOSITORY || '';
  const apiBase = (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/+$/, '');
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL_OPEN_RATTLE || '';

  if (!eventPath || !fs.existsSync(eventPath) || !fullRepo.includes('/')) {
    throw new Error('Missing GITHUB_EVENT_PATH or valid GITHUB_REPOSITORY');
  }

  const [repoOwner, repoName] = fullRepo.split('/');
  const ownerLogin = (process.env.OWNER_LOGIN || repoOwner || '').trim();
  const payload = JSON.parse(fs.readFileSync(eventPath, 'utf8'));
  const action = String(payload.action || '');

  const pr = await resolvePullRequest(apiBase, fullRepo, eventName, payload, token);
  if (!pr || !pr.head || !pr.head.sha || pr.number == null) {
    process.stdout.write(`pr-governance: event=${eventName} action=${action} has no matching open PR; skipping.\n`);
    return;
  }

  const prNumber = pr.number;
  const prAuthor = (pr.user && pr.user.login) || '';
  const headRepoFullName = (pr.head && pr.head.repo && pr.head.repo.full_name) || '';
  const headSha = pr.head.sha;

  const reviews = await fetchAllReviews(apiBase, fullRepo, prNumber, token);
  const verdict = evaluatePrGovernance({
    owner: ownerLogin,
    repo: repoName,
    prAuthor,
    headRepoFullName,
    headSha,
    reviews,
  });

  await githubJson(`${apiBase}/repos/${fullRepo}/statuses/${headSha}`, token, {
    method: 'POST',
    body: {
      state: verdict.state,
      context: STATUS_CONTEXT,
      description: verdict.description.slice(0, 140),
      target_url: pr.html_url || `https://github.com/${fullRepo}/pull/${prNumber}`,
    },
  });

  process.stdout.write(
    `pr-governance: PR #${prNumber} (${headSha.slice(0, 7)}) -> ${STATUS_CONTEXT}=${verdict.state} (${verdict.reason})\n`
  );

  // Best-effort Discord notifications (never fail governance status posting)
  if (webhookUrl.trim()) {
    const alertPayload = { action, pull_request: pr, review: payload.review };
    const shouldNotifyNeedsApproval =
      verdict.notifyExternal && eventName === 'workflow_run' && action === 'requested';

    if (shouldNotifyNeedsApproval) {
      const embed = buildEventEmbed('external_pr_review', alertPayload, fullRepo, { ownerLogin });
      if (embed) {
        const res = await sendWebhook(webhookUrl, buildWebhookPayload(embed));
        process.stdout.write(`pr-governance: discord external_pr_review -> ok=${res.ok}\n`);
      }
    } else if (verdict.reason === 'owner_approved' && eventName === 'pull_request_review') {
      const embed = buildEventEmbed('external_pr_approved', alertPayload, fullRepo, { ownerLogin });
      if (embed) {
        const res = await sendWebhook(webhookUrl, buildWebhookPayload(embed));
        process.stdout.write(`pr-governance: discord external_pr_approved -> ok=${res.ok}\n`);
      }
    }
  }
}

if (require.main === module) {
  main().catch((err) => {
    process.stderr.write(`pr-governance error: ${err && err.message ? err.message : String(err)}\n`);
    process.exit(1);
  });
}

module.exports = {
  STATUS_CONTEXT,
  MAX_PR_PAGES,
  evaluatePrGovernance,
  extractWorkflowRunPrCandidate,
  resolvePullRequest,
};
