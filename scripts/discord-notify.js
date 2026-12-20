#!/usr/bin/env node
'use strict';

const fs = require('node:fs');

const DEFAULT_REPO = 'jjongguet/open-rattle';
const FOOTER_TEXT = 'open-rattle · #product-logs-open-rattle';
const WEBHOOK_USERNAME = 'open-rattle';

function sanitizeDiscordText(text, maxLen = 500) {
  if (text === null || text === undefined) return '';
  let out = String(text)
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .replace(/@(everyone|here)/gi, '@\u200b$1')
    .replace(/<@([!&]?\d+)>/g, '<@\u200b$1>')
    .replace(/@([A-Za-z0-9_.-]+)/g, '@\u200b$1')
    .trim();
  const limit = Number.isInteger(maxLen) && maxLen > 3 ? maxLen : 500;
  if (out.length > limit) {
    out = `${out.slice(0, limit - 3)}...`;
  }
  return out;
}

function buildEmbed({ title, description, url, color, fields, footer, timestamp }) {
  const embed = {
    title: sanitizeDiscordText(title, 256),
    color: typeof color === 'number' ? color : 0x64748b,
    footer: { text: sanitizeDiscordText(footer || FOOTER_TEXT, 128) },
    timestamp: timestamp || new Date().toISOString(),
  };
  if (description) {
    embed.description = sanitizeDiscordText(description, 2000);
  }
  if (typeof url === 'string' && /^https:\/\//.test(url)) {
    embed.url = url;
  }
  if (Array.isArray(fields) && fields.length > 0) {
    embed.fields = fields.slice(0, 10).map((f) => ({
      name: sanitizeDiscordText(f.name, 256) || 'info',
      value: sanitizeDiscordText(f.value, 1024) || '—',
      inline: Boolean(f.inline),
    }));
  }
  return embed;
}

function buildEventEmbed(eventName, payload, repo = DEFAULT_REPO, { ownerLogin = 'jjongguet' } = {}) {
  if (!payload || typeof payload !== 'object') return null;
  const action = String(payload.action || '');
  const event = String(eventName || '');
  const owner = String(ownerLogin || 'jjongguet').trim() || 'jjongguet';

  if (event === 'external_pr_review') {
    const pr = payload.pull_request || {};
    const num = pr.number != null ? String(pr.number) : '?';
    const headRepo = (pr.head && pr.head.repo && pr.head.repo.full_name) || 'deleted-fork';
    const branch = (pr.head && pr.head.ref) || 'unknown';
    const author = (pr.user && pr.user.login) || 'unknown';
    return buildEmbed({
      title: `External PR needs @${owner} approval: #${num}`,
      description: pr.title || '',
      url: pr.html_url,
      color: 0xf59e0b,
      fields: [
        { name: 'Author', value: author, inline: true },
        { name: 'Head Repo', value: headRepo, inline: true },
        { name: 'Branch', value: branch, inline: true },
        { name: 'Action', value: action || 'updated', inline: true },
        { name: 'Status', value: 'owner-approval-gate: failure', inline: true },
      ],
    });
  }

  if (event === 'external_pr_approved') {
    const pr = payload.pull_request || {};
    const num = pr.number != null ? String(pr.number) : '?';
    const headRepo = (pr.head && pr.head.repo && pr.head.repo.full_name) || 'deleted-fork';
    const author = (pr.user && pr.user.login) || 'unknown';
    const reviewer = (payload.review && payload.review.user && payload.review.user.login) || owner;
    return buildEmbed({
      title: `External PR approved by @${owner}: #${num}`,
      description: pr.title || '',
      url: pr.html_url,
      color: 0x22c55e,
      fields: [
        { name: 'Author', value: author, inline: true },
        { name: 'Head Repo', value: headRepo, inline: true },
        { name: 'Approved By', value: reviewer, inline: true },
        { name: 'Status', value: 'owner-approval-gate: success', inline: true },
      ],
    });
  }

  if (event === 'push') {
    if (String(payload.ref || '') !== 'refs/heads/main') return null;
    const head = payload.head_commit;
    if (!head || typeof head !== 'object') return null;
    const firstLine = String(head.message || '').split(/\r?\n/)[0].trim();
    const prMatch = firstLine.match(/\(#(\d+)\)$/);
    const title = prMatch ? `PR #${prMatch[1]} merged to main` : `Merged to main: ${firstLine || 'update'}`;
    const sha = head.id ? String(head.id).slice(0, 7) : 'unknown';
    const author =
      (payload.sender && payload.sender.login) ||
      (payload.pusher && payload.pusher.name) ||
      (head.author && (head.author.username || head.author.name)) ||
      'unknown';
    const commitCount = Array.isArray(payload.commits) && payload.commits.length > 0 ? payload.commits.length : 1;
    return buildEmbed({
      title,
      description: firstLine,
      url: head.url || payload.compare,
      color: 0x22c55e,
      fields: [
        { name: 'Author', value: author, inline: true },
        { name: 'Commit', value: sha, inline: true },
        { name: 'Commits', value: String(commitCount), inline: true },
      ],
      timestamp: head.timestamp || new Date().toISOString(),
    });
  }

  if (event === 'pull_request') {
    const pr = payload.pull_request || {};
    if (action !== 'closed' || pr.merged !== true) return null;
    const num = pr.number != null ? String(pr.number) : '?';
    const author = (pr.user && pr.user.login) || 'unknown';
    const mergeSha = pr.merge_commit_sha ? String(pr.merge_commit_sha).slice(0, 7) : 'unknown';
    const changed = `${pr.changed_files ?? '?'} files (+${pr.additions ?? 0}/-${pr.deletions ?? 0})`;
    return buildEmbed({
      title: `PR #${num} merged to main`,
      description: pr.title || '',
      url: pr.html_url,
      color: 0x22c55e,
      fields: [
        { name: 'Author', value: author, inline: true },
        { name: 'Merge Commit', value: mergeSha, inline: true },
        { name: 'Changes', value: changed, inline: true },
      ],
      timestamp: pr.merged_at || new Date().toISOString(),
    });
  }

  if (event === 'issues') {
    if (action !== 'opened') return null;
    const issue = payload.issue || {};
    const num = issue.number != null ? String(issue.number) : '?';
    const author = (issue.user && issue.user.login) || 'unknown';
    const labels = Array.isArray(issue.labels)
      ? issue.labels.map((l) => l && l.name).filter(Boolean).join(', ')
      : '';
    return buildEmbed({
      title: `New issue #${num}: ${issue.title || ''}`,
      description: issue.body || '',
      url: issue.html_url,
      color: 0x3b82f6,
      fields: [
        { name: 'Author', value: author, inline: true },
        { name: 'Labels', value: labels || 'none', inline: true },
      ],
      timestamp: issue.created_at || new Date().toISOString(),
    });
  }

  if (event === 'release') {
    if (action !== 'published') return null;
    const rel = payload.release || {};
    const tag = rel.tag_name || 'unknown';
    const author = (rel.author && rel.author.login) || 'unknown';
    return buildEmbed({
      title: `Release published: ${tag}`,
      description: rel.body || '',
      url: rel.html_url,
      color: 0x8b5cf6,
      fields: [
        { name: 'Name', value: rel.name || tag, inline: true },
        { name: 'Author', value: author, inline: true },
      ],
      timestamp: rel.published_at || new Date().toISOString(),
    });
  }

  if (event === 'workflow_run') {
    const run = payload.workflow_run || {};
    if (action !== 'completed' || String(run.conclusion || '').toLowerCase() !== 'failure') {
      return null;
    }
    const branch = String(run.head_branch || '');
    const runEvent = String(run.event || '');
    const wfName = String(run.name || 'Workflow');
    const isProtectedFailure = branch === 'main' || runEvent === 'push' || wfName === 'Release';
    if (!isProtectedFailure) return null;

    const sha = run.head_sha ? String(run.head_sha).slice(0, 7) : 'unknown';
    const actor = (run.actor && run.actor.login) || (payload.sender && payload.sender.login) || 'unknown';
    return buildEmbed({
      title: `Workflow failed: ${wfName} (${branch || 'unknown'})`,
      description: `Repository: ${repo}`,
      url: run.html_url,
      color: 0xef4444,
      fields: [
        { name: 'Event', value: runEvent || 'unknown', inline: true },
        { name: 'Commit', value: sha, inline: true },
        { name: 'Actor', value: actor, inline: true },
      ],
      timestamp: run.updated_at || new Date().toISOString(),
    });
  }

  return null;
}

function buildWebhookPayload(embed) {
  return {
    username: WEBHOOK_USERNAME,
    allowed_mentions: { parse: [] },
    embeds: [embed],
  };
}

async function sendWebhook(webhookUrl, body, { timeoutMs = 8000, fetchImpl = globalThis.fetch } = {}) {
  if (!webhookUrl || typeof webhookUrl !== 'string' || !/^https:\/\/discord(?:app)?\.com\/api\/webhooks\//.test(webhookUrl.trim())) {
    return { ok: false, skipped: true, error: 'missing or invalid webhook URL' };
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, skipped: true, error: 'fetch unavailable' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(webhookUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, status: res.status, error: `Discord webhook returned HTTP ${res.status}` };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    return { ok: false, error: err && err.name === 'AbortError' ? 'webhook timeout' : 'webhook request failed' };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL_OPEN_RATTLE || '';
  if (!webhookUrl.trim()) {
    process.stdout.write('discord-notify: DISCORD_WEBHOOK_URL_OPEN_RATTLE not set; skipping.\n');
    return;
  }
  const eventName = process.env.GITHUB_EVENT_NAME || '';
  const eventPath = process.env.GITHUB_EVENT_PATH || '';
  const repo = process.env.GITHUB_REPOSITORY || DEFAULT_REPO;
  if (!eventName || !eventPath || !fs.existsSync(eventPath)) {
    process.stdout.write('discord-notify: no GitHub event payload; skipping.\n');
    return;
  }
  let payload;
  try {
    payload = JSON.parse(fs.readFileSync(eventPath, 'utf8'));
  } catch {
    process.stdout.write('discord-notify: unreadable GitHub event payload; skipping.\n');
    return;
  }
  const ownerLogin = (process.env.OWNER_LOGIN || '').trim() || undefined;
  const embed = buildEventEmbed(eventName, payload, repo, ownerLogin ? { ownerLogin } : undefined);
  if (!embed) {
    process.stdout.write(`discord-notify: no alert mapped for event=${eventName} action=${payload.action || ''}.\n`);
    return;
  }
  const res = await sendWebhook(webhookUrl, buildWebhookPayload(embed));
  if (res.ok) {
    process.stdout.write(`discord-notify: sent alert (${eventName}, HTTP ${res.status}).\n`);
  } else {
    process.stdout.write(`discord-notify: non-fatal send failure (${res.error}).\n`);
  }
}

if (require.main === module) {
  main().catch(() => {
    process.stdout.write('discord-notify: non-fatal unexpected error.\n');
    process.exit(0);
  });
}

module.exports = {
  DEFAULT_REPO,
  FOOTER_TEXT,
  WEBHOOK_USERNAME,
  sanitizeDiscordText,
  buildEmbed,
  buildEventEmbed,
  buildWebhookPayload,
  sendWebhook,
};
