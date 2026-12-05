import type { AgentEvent } from '@agent-city/spec';
import { createSseParser, fromPeerEvent, isValidHandle, toTeamEvent } from './team.js';

/**
 * Sync with a self-hosted AgentCity team server (opt-in: `agentcity sync join`).
 *
 * - Out: this engine's own events, REDUCED (team.ts toTeamEvent), batched to POST /api/events. The queue is
 *   bounded and sending never blocks a hook (principle 6).
 * - In: GET /api/stream (SSE) carries `{ handle, event }` from the other members; the handle is assigned by
 *   the server from SSO. Events go through fromPeerEvent (reduced again, namespaced, tagged `peer`) into the
 *   same path as the team city: shown, never stored, audited or policy-checked.
 *
 * Trust: the server is the team's own and assigns every handle. A compromised server could show made-up
 * teammates (bounded by the engine's peer limits) but can never write to memory, the audit log or policies.
 */
export type SyncOptions = { url: string; token: string };
export type SyncState = 'connecting' | 'live' | 'offline' | 'unauthorized';
export type SyncStatus = { url: string; state: SyncState; sent: number; dropped: number; lastEventAt?: string; error?: string };
export type SyncHandle = { publish(ev: AgentEvent): void; status(): SyncStatus; close(): void };
export type SyncDeps = { fetch?: typeof fetch; flushMs?: number };

const MAX_QUEUE = 1_000;
const BATCH = 100;
/** Whole team, per second: more is a flood and is dropped. */
const MAX_TEAM_EVENTS_PER_SECOND = 200;
const UNAUTHORIZED_RETRY_MS = 10 * 60 * 1000;

/** Returns an error, or null: https, or http only on this machine. */
export function checkSyncUrl(u: string): string | null {
  let url: URL;
  try { url = new URL(u); } catch { return 'the server URL is not valid'; }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return 'the server URL must be https://';
  return null;
}

export function startSync(opts: SyncOptions, onPeerEvent: (ev: AgentEvent) => void, deps: SyncDeps = {}): SyncHandle {
  const bad = checkSyncUrl(opts.url);
  if (bad) throw new Error(bad);
  const base = new URL(opts.url).origin;
  const doFetch = deps.fetch ?? fetch;
  const auth = { authorization: `Bearer ${opts.token}` };
  const status: SyncStatus = { url: base, state: 'connecting', sent: 0, dropped: 0 };
  let closed = false;

  // ---- out: bounded queue, batched, retried with backoff
  const queue: AgentEvent[] = [];
  let sending = false;
  let sendBackoff = 1_000;
  const sendAbort = new AbortController();
  let flushTimer: NodeJS.Timeout | null = null;
  const schedule = (ms: number): void => {
    if (closed || flushTimer) return;
    flushTimer = setTimeout(() => { flushTimer = null; void flush(); }, ms);
    flushTimer.unref();
  };
  const flush = async (): Promise<void> => {
    if (closed || sending || !queue.length || status.state === 'unauthorized') return;
    sending = true;
    const batch = queue.slice(0, BATCH);
    try {
      const res = await doFetch(`${base}/api/events`, {
        method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify(batch), redirect: 'error',
        signal: AbortSignal.any([sendAbort.signal, AbortSignal.timeout(5_000)]),
      });
      if (res.status === 401) { unauthorized(); return; }
      if (res.status === 429) throw new Error('rate limited');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      queue.splice(0, batch.length);
      status.sent += batch.length;
      sendBackoff = 1_000;
      if (queue.length) schedule(0);
    } catch (e) {
      status.error = (e as Error).message;
      schedule(sendBackoff);
      sendBackoff = Math.min(sendBackoff * 2, 30_000);
    } finally {
      sending = false;
    }
  };

  /** Token rejected: drop what is queued (it would never be accepted) and check again only every 10 minutes. */
  const unauthorized = (): void => {
    Object.assign(status, { state: 'unauthorized', error: 'device token revoked or invalid' });
    status.dropped += queue.length;
    queue.length = 0;
  };

  // ---- in: SSE with reconnects
  const seen = new Set<string>();
  let ac: AbortController | null = null;
  let retryTimer: NodeJS.Timeout | null = null;
  let backoff = 1_000;
  const retry = (ms: number): void => {
    if (closed) return;
    retryTimer = setTimeout(() => void connect(), ms + Math.floor(Math.random() * 500));
    retryTimer.unref();
  };
  const connect = async (): Promise<void> => {
    if (closed) return;
    ac = new AbortController();
    try {
      // redirect: 'error' everywhere: the device token is only ever sent to the configured origin
      const res = await doFetch(`${base}/api/stream`, { headers: { ...auth, accept: 'text/event-stream' }, signal: ac.signal, redirect: 'error' });
      if (res.status === 401) { unauthorized(); retry(UNAUTHORIZED_RETRY_MS); return; }
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      Object.assign(status, { state: 'live', error: undefined });
      backoff = 1_000;
      void flush();
      let windowStart = Date.now();
      let inWindow = 0;
      const parse = createSseParser((data) => {
        const now = Date.now();
        if (now - windowStart >= 1_000) { windowStart = now; inWindow = 0; }
        if (++inWindow > MAX_TEAM_EVENTS_PER_SECOND) return;
        let msg: { handle?: unknown; event?: unknown };
        try { msg = JSON.parse(data) as typeof msg; } catch { return; }
        if (typeof msg.handle !== 'string' || !isValidHandle(msg.handle)) return;
        const ev = fromPeerEvent(msg.event, msg.handle, 'server');
        if (!ev || seen.has(ev.id)) return;
        seen.add(ev.id);
        if (seen.size > 10_000) seen.delete(seen.values().next().value as string);
        status.lastEventAt = ev.ts;
        onPeerEvent(ev);
      });
      const dec = new TextDecoder();
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) parse(dec.decode(chunk, { stream: true }));
      throw new Error('stream ended');
    } catch (e) {
      ac?.abort();
      if (closed) return;
      Object.assign(status, { state: 'offline', error: (e as Error).message });
      retry(backoff);
      backoff = Math.min(backoff * 2, 30_000);
    }
  };
  void connect();

  return {
    publish(ev) {
      if (closed || ev.peer || status.state === 'unauthorized') return; // never re-share what came from others
      queue.push(toTeamEvent(ev));
      if (queue.length > MAX_QUEUE) status.dropped += queue.splice(0, queue.length - MAX_QUEUE).length;
      schedule(queue.length >= BATCH ? 0 : (deps.flushMs ?? 500));
    },
    status: () => ({ ...status }),
    close() {
      closed = true;
      if (flushTimer) clearTimeout(flushTimer);
      if (retryTimer) clearTimeout(retryTimer);
      ac?.abort();
      sendAbort.abort();
    },
  };
}
