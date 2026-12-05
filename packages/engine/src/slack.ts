import { WebSocket } from 'ws';
import { redactSecrets, type ApprovalDecision, type PendingApproval } from '@agent-city/spec';

/**
 * Approve or deny from Slack, without exposing the PC (opt-in).
 *
 * Uses Slack Socket Mode: the engine opens an OUTBOUND WebSocket to Slack (apps.connections.open), so no
 * public URL or tunnel is needed. Pending approvals are posted to one channel with Allow / Deny buttons;
 * a click counts only if it comes from an allow-listed Slack user, on the very message we posted, in that
 * channel. Messages are updated with the outcome, whoever decided (Slack, the PC, the phone, a timeout).
 *
 * Tokens come from the environment (AGENTCITY_SLACK_APP_TOKEN xapp-..., AGENTCITY_SLACK_BOT_TOKEN xoxb-...)
 * and are never stored, logged or returned. What Slack receives: tool, project, action, the step target
 * (secrets redacted, clipped to 300 characters, escaped) and the reason or policy id.
 *
 * APIs: https://docs.slack.dev/apis/events-api/using-socket-mode · chat.postMessage · chat.update
 */
export type SlackApprovalsOptions = {
  appToken: string;
  botToken: string;
  /** Channel id (C… or G…) where approvals are posted. */
  channel: string;
  /** Slack user ids (U…/W…) allowed to decide. Required: being in the channel is not enough. */
  approvers: string[];
};
export type SlackDeps = {
  fetch?: typeof fetch;
  /** Base URL of the Slack Web API (tests). Default https://slack.com/api */
  apiBase?: string;
  /** WebSocket factory (tests). */
  connect?: (url: string) => WebSocket;
  /** Most approvals tracked at once (tests). Default 500. */
  maxTracked?: number;
};
export type SlackState = 'connecting' | 'live' | 'offline' | 'error';
export type SlackApprovals = {
  notifyPending(a: PendingApproval): void;
  notifyResolved(requestId: string, d: ApprovalDecision): void;
  status(): { state: SlackState; error?: string };
  close(): void;
};

export const SLACK_ALLOW = 'agentcity_allow';
export const SLACK_DENY = 'agentcity_deny';
const API_TIMEOUT_MS = 5_000;
const MAX_TRACKED = 500;
/** Slack errors that retrying cannot fix: stop and report instead of looping. */
const FATAL = /^(invalid_auth|token_revoked|token_expired|not_allowed_token_type|account_inactive|missing_scope)$/;

export const SLACK_APP_TOKEN_RE = /^xapp-[A-Za-z0-9-]{10,}$/;
export const SLACK_BOT_TOKEN_RE = /^xoxb-[A-Za-z0-9-]{10,}$/;
export const SLACK_CHANNEL_RE = /^[CG][A-Z0-9]{6,}$/;
export const SLACK_USER_RE = /^[UW][A-Z0-9]{6,}$/;

/** Returns an error message, or null when the options can start Slack approvals. */
export function validateSlackOptions(o: Partial<SlackApprovalsOptions>): string | null {
  if (!o.appToken || !SLACK_APP_TOKEN_RE.test(o.appToken)) return 'AGENTCITY_SLACK_APP_TOKEN must be an app-level token (xapp-…) with connections:write';
  if (!o.botToken || !SLACK_BOT_TOKEN_RE.test(o.botToken)) return 'AGENTCITY_SLACK_BOT_TOKEN must be a bot token (xoxb-…) with chat:write';
  if (!o.channel || !SLACK_CHANNEL_RE.test(o.channel)) return 'slack channel must be a channel id (C… or G…)';
  if (!o.approvers?.length || !o.approvers.every((u) => SLACK_USER_RE.test(u))) return 'at least one approver Slack user id (U…) is required';
  return null;
}

/** Slack mrkdwn: escape the three control characters so event text can never form links or mentions. */
export const escapeMrkdwn = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export type SlackOutcome = { decision: 'allow' | 'deny' | 'expired'; by?: string };

export function approvalBlocks(a: PendingApproval, outcome?: SlackOutcome): { text: string; blocks: unknown[] } {
  const ev = a.event;
  const clip = (s: string | undefined, n: number): string => escapeMrkdwn(redactSecrets(s ?? '').slice(0, n));
  const action = clip(ev.step?.action ?? ev.kind, 80);
  const target = clip(ev.step?.target, 300);
  const head = `*${clip(ev.source.tool, 40)}*${ev.session.project ? ` · ${clip(ev.session.project, 80)}` : ''} · ${action}`;
  const label = !outcome ? '' : outcome.decision === 'allow' ? '✅ allowed / permitido'
    : outcome.decision === 'deny' ? '⛔ denied / denegado' : '⌛ no longer tracked here: decide on the PC / ya no se sigue aquí: decide en el PC';
  const text = outcome
    ? `AgentCity: ${label}${outcome.by ? ` (${clip(outcome.by, 60)})` : ''} · ${action}`
    : `AgentCity: approval pending / aprobación pendiente · ${action}`;
  const blocks: unknown[] = [
    { type: 'section', text: { type: 'mrkdwn', text: head } },
    ...(target ? [{ type: 'section', text: { type: 'mrkdwn', text: '```' + target.replace(/```/g, "'''") + '```' } }] : []),
    ...(a.reason || a.policyId ? [{ type: 'context', elements: [{ type: 'mrkdwn', text: clip(a.reason ?? `policy: ${a.policyId}`, 200) }] }] : []),
  ];
  if (outcome) blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text }] });
  else {
    blocks.push({
      type: 'actions',
      elements: [
        { type: 'button', style: 'primary', action_id: SLACK_ALLOW, value: a.requestId, text: { type: 'plain_text', text: 'Permitir · Allow' } },
        { type: 'button', style: 'danger', action_id: SLACK_DENY, value: a.requestId, text: { type: 'plain_text', text: 'Denegar · Deny' } },
      ],
    });
  }
  return { text, blocks };
}

type Envelope = {
  envelope_id?: string;
  type?: string;
  payload?: {
    type?: string;
    user?: { id?: string };
    channel?: { id?: string };
    container?: { message_ts?: string };
    actions?: { action_id?: string; value?: string }[];
  };
};

/** One approval we posted (or are posting). `resolved` is set when it was decided before Slack answered. */
type Tracked = { approval: PendingApproval; ts?: string; resolved?: SlackOutcome };

export function startSlackApprovals(
  opts: SlackApprovalsOptions,
  decide: (requestId: string, d: ApprovalDecision) => boolean,
  deps: SlackDeps = {},
): SlackApprovals {
  const doFetch = deps.fetch ?? fetch;
  const api = deps.apiBase ?? 'https://slack.com/api';
  const connect = deps.connect ?? ((url: string) => new WebSocket(url));
  const maxTracked = deps.maxTracked ?? MAX_TRACKED;
  const approvers = new Set(opts.approvers);
  const tracked = new Map<string, Tracked>();
  const status: { state: SlackState; error?: string } = { state: 'connecting' };
  let ws: WebSocket | null = null;
  let timer: NodeJS.Timeout | null = null;
  let closed = false;
  let backoff = 1_000;

  // Errors never contain tokens: only Slack's error code or the HTTP status.
  const call = async (method: string, token: string, body?: unknown): Promise<Record<string, unknown>> => {
    const res = await doFetch(`${api}/${method}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=utf-8' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || data.ok !== true) {
      const code = typeof data.error === 'string' ? data.error : `HTTP ${res.status}`;
      throw Object.assign(new Error(`slack ${method}: ${code}`), { code });
    }
    return data;
  };
  const noteError = (err: unknown): void => { status.error = (err as Error).message; };

  const update = (t: Tracked, outcome: SlackOutcome): void => {
    if (!t.ts || closed) return;
    call('chat.update', opts.botToken, { channel: opts.channel, ts: t.ts, ...approvalBlocks(t.approval, outcome) }).catch(noteError);
  };

  const retry = (): void => {
    if (closed) return;
    const jitter = Math.floor(Math.random() * 500);
    timer = setTimeout(() => void open(), backoff + jitter);
    timer.unref();
    backoff = Math.min(backoff * 2, 60_000);
  };

  const onEnvelope = (env: Envelope): void => {
    if (env.envelope_id) ws?.send(JSON.stringify({ envelope_id: env.envelope_id })); // ack within 3 s
    if (env.type === 'hello') { status.state = 'live'; delete status.error; backoff = 1_000; return; }
    if (env.type === 'disconnect') { ws?.close(); return; }
    if (env.type !== 'interactive' || env.payload?.type !== 'block_actions') return;
    const p = env.payload;
    const user = p.user?.id ?? '';
    if (!approvers.has(user)) return; // not allowed to decide: the buttons stay for someone who is
    if (p.channel?.id !== opts.channel) return; // only clicks in our channel...
    for (const act of p.actions ?? []) {
      const decision = act.action_id === SLACK_ALLOW ? 'allow' : act.action_id === SLACK_DENY ? 'deny' : null;
      const t = tracked.get(act.value ?? '');
      if (!decision || !t?.ts || t.resolved) continue;
      if (p.container?.message_ts !== t.ts) continue; // ...on the very message we posted for this approval
      decide(t.approval.requestId, { decision, by: `slack:${user}` });
    }
  };

  const open = async (): Promise<void> => {
    if (closed) return;
    status.state = 'connecting';
    try {
      const { url } = await call('apps.connections.open', opts.appToken);
      if (closed) return; // closed while asking Slack for a socket URL: never open it
      if (typeof url !== 'string' || !/^wss?:\/\//.test(url)) throw new Error('slack apps.connections.open: no url');
      const sock = connect(url);
      ws = sock;
      sock.on('open', () => { if (closed) sock.close(); });
      sock.on('message', (data) => {
        if (closed) return;
        try { onEnvelope(JSON.parse(String(data)) as Envelope); } catch { /* malformed: ignore */ }
      });
      sock.on('close', () => { if (ws === sock) { ws = null; if (!closed) { status.state = 'offline'; retry(); } } });
      sock.on('error', () => { /* 'close' follows */ });
    } catch (err) {
      status.state = 'error';
      noteError(err);
      if (!FATAL.test(String((err as { code?: unknown }).code ?? ''))) retry(); // a revoked token will not fix itself
    }
  };
  void open();

  return {
    notifyPending(a) {
      if (closed || tracked.has(a.requestId)) return;
      if (tracked.size >= maxTracked) {
        // Bounded memory: the oldest one stops being decidable here; say so on its message.
        const [oldId, old] = tracked.entries().next().value as [string, Tracked];
        tracked.delete(oldId);
        update(old, { decision: 'expired' });
      }
      const t: Tracked = { approval: a };
      tracked.set(a.requestId, t);
      call('chat.postMessage', opts.botToken, { channel: opts.channel, ...approvalBlocks(a) }).then((data) => {
        if (typeof data.ts !== 'string') return;
        t.ts = data.ts;
        if (t.resolved) { tracked.delete(a.requestId); update(t, t.resolved); } // decided while posting
        else if (tracked.get(a.requestId) !== t) update(t, { decision: 'expired' }); // evicted while posting
      }, (err: unknown) => { noteError(err); if (tracked.get(a.requestId) === t) tracked.delete(a.requestId); });
    },
    notifyResolved(requestId, d) {
      const t = tracked.get(requestId);
      if (!t || closed) return;
      const outcome: SlackOutcome = { decision: d.decision, ...(d.by ? { by: d.by } : {}) };
      if (!t.ts) { t.resolved = outcome; return; } // the post is in flight: update when Slack answers
      tracked.delete(requestId);
      update(t, outcome);
    },
    status: () => ({ ...status }),
    close() {
      closed = true;
      if (timer) clearTimeout(timer);
      ws?.close();
      ws = null;
    },
  };
}
