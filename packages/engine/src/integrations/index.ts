/**
 * Opt-in integrations (principle 1: nothing leaves the PC unless the user enables it).
 *
 * - GitHub: posts the session card as a PR comment.
 *   REST: POST /repos/{owner}/{repo}/issues/{issue_number}/comments
 *   https://docs.github.com/en/rest/issues/comments#create-an-issue-comment
 *   Token from GITHUB_TOKEN or `gh auth token`; never stored, logged or returned.
 * - Slack: notifies pending approvals to an incoming webhook (fire-and-forget, 3 s timeout).
 *   https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks
 *   Approving FROM Slack is a separate opt-in feature over Socket Mode (outbound only, no public URL): see ../slack.ts.
 * - OTel: exports a session as OTLP/HTTP JSON, only on explicit request.
 */
import { execFile } from 'node:child_process';
import { redactSecrets, type AgentEvent, type IntegrationConfig, type IntegrationId, type PendingApproval } from '@agent-city/spec';
import { exportOtlp, toOtelSpans } from '@agent-city/sdk';
import { sessionCardMarkdown } from './card.js';
import { INTEGRATION_IDS, isIntegrationId, loadIntegrations, saveIntegrations, toStatus, validateTarget } from './config.js';

export { sessionCardMarkdown, summarizeSession, displayPath, type SessionCard } from './card.js';
export { loadIntegrations, validateTarget, maskTarget, type IntegrationsConfig } from './config.js';

export const GITHUB_API_VERSION = '2026-03-10';
export const SLACK_TIMEOUT_MS = 3000;

export type IntegrationDeps = {
  fetch?: typeof fetch;
  githubApi?: string;
  /** Resolves the GitHub token; default: GITHUB_TOKEN, then `gh auth token`. */
  githubToken?: () => Promise<string | undefined>;
  userHome?: string;
};

export type IntegrationContext = {
  home: string;
  port: () => number;
  sessionEvents: (id: string) => AgentEvent[];
};

export type RouteResult = { status: number; data: unknown };

export type Integrations = {
  /** Handles integration routes; returns undefined when the path is not an integration route. */
  route(method: string, path: string, body: () => Promise<unknown>): Promise<RouteResult | undefined>;
  /** Called once per new pending approval. Never throws, never waits. */
  onApprovalPending(a: PendingApproval): void;
};

export function defaultGithubToken(): Promise<string | undefined> {
  const env = process.env.GITHUB_TOKEN?.trim();
  if (env) return Promise.resolve(env);
  return new Promise((resolve) => {
    try {
      execFile('gh', ['auth', 'token'], { timeout: 5000, windowsHide: true }, (err, stdout) => {
        resolve(err ? undefined : String(stdout).trim() || undefined);
      });
    } catch {
      resolve(undefined);
    }
  });
}

const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function createIntegrations(ctx: IntegrationContext, deps: IntegrationDeps = {}): Integrations {
  const doFetch = deps.fetch ?? globalThis.fetch;
  const githubApi = (deps.githubApi ?? process.env.AGENTCITY_GITHUB_API ?? 'https://api.github.com').replace(/\/+$/, '');
  const getToken = deps.githubToken ?? defaultGithubToken;
  let cfg = loadIntegrations(ctx.home);
  const lastError = new Map<IntegrationId, string>();
  const fail = (id: IntegrationId, msg: string): void => void lastError.set(id, redactSecrets(msg));

  const list = () => INTEGRATION_IDS.map((id) => toStatus(id, cfg[id], lastError.get(id)));

  const put = (id: IntegrationId, body: unknown): RouteResult => {
    const b = (body ?? {}) as Partial<IntegrationConfig>;
    if (typeof b.enabled !== 'boolean') return { status: 400, data: { error: 'enabled:boolean required' } };
    if (b.target !== undefined && typeof b.target !== 'string') return { status: 400, data: { error: 'target must be a string' } };
    const target = b.target?.trim() || cfg[id].target;
    if (b.target?.trim()) {
      const e = validateTarget(id, b.target.trim());
      if (e) return { status: 400, data: { error: e } };
    }
    if (b.enabled && !target) return { status: 400, data: { error: `${id} needs a target to be enabled` } };
    cfg = { ...cfg, [id]: { enabled: b.enabled, ...(target ? { target } : {}) } };
    lastError.delete(id);
    saveIntegrations(ctx.home, cfg);
    return { status: 200, data: toStatus(id, cfg[id]) };
  };

  const shareGithub = async (sessionId: string, body: unknown): Promise<RouteResult> => {
    const c = cfg.github;
    if (!c.enabled || !c.target) return { status: 404, data: { error: 'github integration is not enabled' } };
    const pr = (body as { pr?: unknown } | undefined)?.pr;
    if (typeof pr !== 'number' || !Number.isInteger(pr) || pr <= 0) return { status: 400, data: { error: 'pr:number required' } };
    const events = ctx.sessionEvents(sessionId);
    if (!events.length) return { status: 404, data: { error: 'session not found' } };
    const lang = (body as { lang?: unknown } | undefined)?.lang === 'es' ? 'es' : 'en';
    const markdown = sessionCardMarkdown(sessionId, events, deps.userHome, lang);
    const token = await getToken();
    if (!token) return { status: 400, data: { error: 'no GitHub token: set GITHUB_TOKEN or run "gh auth login"' } };
    const scrub = (s: string): string => redactSecrets(s.split(token).join('[REDACTED]'));
    try {
      const res = await doFetch(`${githubApi}/repos/${c.target}/issues/${pr}/comments`, {
        method: 'POST',
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${token}`,
          'x-github-api-version': GITHUB_API_VERSION,
          'content-type': 'application/json',
          'user-agent': 'agentcity',
        },
        body: JSON.stringify({ body: markdown }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        const msg = `GitHub API HTTP ${res.status}`;
        fail('github', msg);
        return { status: 502, data: { error: msg } };
      }
      const data = (await res.json().catch(() => ({}))) as { html_url?: unknown; id?: unknown };
      lastError.delete('github');
      return { status: 200, data: { ok: true, ...(typeof data.html_url === 'string' ? { url: data.html_url } : {}), markdown } };
    } catch (e) {
      const msg = scrub(`GitHub request failed: ${errMsg(e)}`);
      fail('github', msg);
      return { status: 502, data: { error: msg } };
    }
  };

  const exportOtel = async (sessionId: string, body: unknown): Promise<RouteResult> => {
    const given = (body as { endpoint?: unknown } | undefined)?.endpoint;
    let endpoint: string;
    if (given !== undefined) {
      if (typeof given !== 'string' || validateTarget('otel', given)) return { status: 400, data: { error: 'endpoint must be an http(s) URL' } };
      endpoint = given;
    } else {
      if (!cfg.otel.enabled || !cfg.otel.target) return { status: 404, data: { error: 'otel integration is not enabled and no endpoint given' } };
      endpoint = cfg.otel.target;
    }
    const events = ctx.sessionEvents(sessionId);
    if (!events.length) return { status: 404, data: { error: 'session not found' } };
    const spans = toOtelSpans(events).resourceSpans.reduce((n, r) => n + r.scopeSpans.reduce((m, s) => m + s.spans.length, 0), 0);
    const r = await exportOtlp(events, endpoint, { fetch: doFetch, timeoutMs: 5000 });
    if (!r.ok) {
      const msg = redactSecrets(r.error ?? `OTLP HTTP ${r.status ?? '?'}`);
      fail('otel', msg);
      return { status: 502, data: { error: msg } };
    }
    lastError.delete('otel');
    return { status: 200, data: { spans } };
  };

  const onApprovalPending = (a: PendingApproval): void => {
    try {
      const c = cfg.slack;
      const url = c.target;
      if (!c.enabled || !url) return;
      const step = a.event.step;
      const action = redactSecrets(step?.action ?? a.event.kind).slice(0, 100);
      const target = redactSecrets(step?.target ?? '').slice(0, 200);
      const link = `http://127.0.0.1:${ctx.port()}/`;
      const text = [
        `AgentCity: approval pending / aprobación pendiente (${redactSecrets(a.event.source.tool)})`,
        `Action: ${action}${target ? ` → ${target}` : ''}`,
        `Policy: ${a.policyId ? redactSecrets(a.policyId) : '-'}`,
        `Open: ${link}`,
      ].join('\n');
      doFetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(SLACK_TIMEOUT_MS),
      }).then(
        (res) => (res.ok ? lastError.delete('slack') : fail('slack', `Slack webhook HTTP ${res.status}`)),
        (e: unknown) => fail('slack', `Slack webhook failed: ${errMsg(e)}`.split(url).join('[webhook]')),
      ).catch(() => undefined);
    } catch {
      // never break the approval flow
    }
  };

  const route = async (method: string, p: string, body: () => Promise<unknown>): Promise<RouteResult | undefined> => {
    let mm: RegExpMatchArray | null;
    const dec = (x: RegExpMatchArray): string => decodeURIComponent(x[1] ?? '');
    if (method === 'GET' && p === '/integrations') return { status: 200, data: list() };
    if (method === 'PUT' && (mm = p.match(/^\/integrations\/([^/]+)$/))) {
      const id = dec(mm);
      if (!isIntegrationId(id)) return { status: 404, data: { error: 'unknown integration' } };
      return put(id, await body());
    }
    if (method === 'POST' && (mm = p.match(/^\/sessions\/([^/]+)\/share\/github$/))) return shareGithub(dec(mm), await body());
    if (method === 'POST' && (mm = p.match(/^\/sessions\/([^/]+)\/export\/otel$/))) return exportOtel(dec(mm), await body());
    return undefined;
  };

  return { route, onApprovalPending };
}
