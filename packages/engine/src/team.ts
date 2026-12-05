import http from 'node:http';
import { PEER_HANDLE_RE, parseEvent, redactSecrets, type AgentEvent } from '@agent-city/spec';
import { closeServer, createLanGuard, hardenServer, lanAddresses, listenOn, newLanToken, sendJson, setSafeHeaders } from './lan.js';

/**
 * Team city (protocol 0.5).
 *
 * Sharing: an opt-in listener on the local network streams a REDUCED copy of this engine's own events
 * (what kind of step, which tool, which agent; never commands, paths, content, plans, approvals or lessons).
 * Following: the engine subscribes to teammates' streams and shows their sessions in the city. Received
 * events are re-reduced, tagged with `peer`, and never stored, audited or matched against policies.
 */

export type TeamShareOptions = { port?: number; host?: string; token?: string; handle?: string };
export type TeamShareHandle = {
  port: number; token: string; handle: string; urls: string[];
  publish(ev: AgentEvent): void;
  close(): Promise<void>;
};
export type TeamPeer = { handle: string; url: string; token: string };
export type PeerState = 'connecting' | 'live' | 'offline' | 'unauthorized';
export type PeerStatus = { handle: string; url: string; state: PeerState; lastEventAt?: string; error?: string };

export const isValidHandle = (h: string): boolean => PEER_HANDLE_RE.test(h);

const SNAPSHOT = 100;
const MAX_LISTENERS = 16;
const MAX_BUFFERED = 1024 * 1024;
const HEARTBEAT_MS = 15_000;
/** A reduced event is well under 1 KB: anything bigger is not ours. */
const MAX_SSE_MESSAGE = 64 * 1024;
/** Per teammate: more than this many events per second are dropped (a busy agent sends a few). */
const MAX_EVENTS_PER_SECOND = 50;

const clip = (s: string | undefined, n: number): string | undefined => (s ? redactSecrets(s).slice(0, n) : undefined);

/** The only fields that ever leave the PC through the team stream. */
export function toTeamEvent(ev: AgentEvent): AgentEvent {
  const step = ev.step;
  return {
    v: ev.v,
    id: ev.id,
    ts: ev.ts,
    kind: ev.kind,
    source: { tool: clip(ev.source.tool, 40) ?? '?' },
    session: { id: ev.session.id.slice(0, 128), ...(ev.session.project ? { project: clip(ev.session.project, 80)! } : {}) },
    agent: { id: ev.agent.id.slice(0, 128), ...(ev.agent.role ? { role: clip(ev.agent.role, 40)! } : {}) },
    ...(step ? { step: { action: clip(step.action, 60)!, category: step.category, ...(step.status ? { status: step.status } : {}) } } : {}),
  } as AgentEvent;
}

/** Turns an event from a teammate into one safe to show locally: reduced again, namespaced and tagged. */
/**
 * `via` keeps sources apart: a teammate followed on the LAN (`peer:ana:…`) and the same handle coming
 * from a team server (`peer:srv:ana:…`) never share sessions, agents or limits.
 */
export function fromPeerEvent(raw: unknown, handle: string, via: 'lan' | 'server' = 'lan'): AgentEvent | null {
  const r = parseEvent(raw);
  if (!r.ok) return null;
  const ev = toTeamEvent(r.event);
  // Every id is scoped to the teammate so nothing can collide with local sessions or agents.
  const scope = (id: string): string => (via === 'server' ? `peer:srv:${handle}:${id}` : `peer:${handle}:${id}`);
  return {
    ...ev,
    id: scope(ev.id),
    session: { ...ev.session, id: scope(ev.session.id) },
    agent: { ...ev.agent, id: scope(ev.agent.id) },
    peer: { handle },
  } as AgentEvent;
}

/** Invite link: http://ip:port/#t=<token>&h=<handle>. */
export function parseInvite(link: string): TeamPeer | null {
  let u: URL;
  try { u = new URL(link); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const params = new URLSearchParams(u.hash.replace(/^#/, ''));
  const token = params.get('t') ?? '';
  const handle = params.get('h') ?? '';
  if (!/^[A-Za-z0-9_-]{20,128}$/.test(token) || !isValidHandle(handle)) return null;
  return { handle, token, url: `${u.protocol}//${u.host}` };
}

export async function startTeamShare(recent: () => AgentEvent[], opts: TeamShareOptions = {}): Promise<TeamShareHandle> {
  const token = opts.token ?? newLanToken();
  const handle = opts.handle && isValidHandle(opts.handle) ? opts.handle : 'teammate';
  const guard = createLanGuard(token);
  const listeners = new Set<http.ServerResponse>();

  const write = (res: http.ServerResponse, chunk: string): void => {
    if (res.writableLength > MAX_BUFFERED) { listeners.delete(res); res.destroy(); return; } // slow reader
    res.write(chunk);
  };

  const server = http.createServer((req, res) => {
    setSafeHeaders(res);
    const p = new URL(req.url ?? '/', 'http://x').pathname;
    if (req.method !== 'GET' || p !== '/api/team/stream') return sendJson(res, 404, { error: 'not found' });
    const denied = guard.check(req);
    if (denied) return sendJson(res, denied, { error: denied === 429 ? 'too many attempts' : 'unauthorized' });
    if (listeners.size >= MAX_LISTENERS) return sendJson(res, 503, { error: 'too many listeners' });

    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive' });
    listeners.add(res);
    write(res, `event: hello\ndata: ${JSON.stringify({ handle })}\n\n`);
    for (const ev of recent().filter((e) => !e.peer).slice(-SNAPSHOT)) write(res, `data: ${JSON.stringify(toTeamEvent(ev))}\n\n`);
    req.on('close', () => listeners.delete(res));
  });
  hardenServer(server, { maxConnections: MAX_LISTENERS + 4 });
  const heartbeat = setInterval(() => { for (const l of listeners) write(l, ': ping\n\n'); }, HEARTBEAT_MS);
  heartbeat.unref();

  const host = opts.host ?? '0.0.0.0';
  const port = await listenOn(server, opts.port ?? 0, host);
  const hosts = host === '0.0.0.0' ? lanAddresses() : [host];
  return {
    port, token, handle,
    urls: hosts.map((h) => `http://${h}:${port}/#t=${token}&h=${encodeURIComponent(handle)}`),
    publish(ev) {
      if (ev.peer || listeners.size === 0) return; // never re-share what came from someone else
      const chunk = `data: ${JSON.stringify(toTeamEvent(ev))}\n\n`;
      for (const l of listeners) write(l, chunk);
    },
    async close() {
      clearInterval(heartbeat);
      for (const l of listeners) l.end();
      listeners.clear();
      await closeServer(server);
    },
  };
}

/**
 * Parses an SSE text stream into `data:` payloads (one per message; `event:` names other than message ignored).
 * Scans only new text (linear time) and throws when one message exceeds `maxMessage`, so the caller drops
 * the connection instead of buffering a hostile stream.
 */
export function createSseParser(onData: (data: string) => void, maxMessage = MAX_SSE_MESSAGE): (chunk: string) => void {
  let buf = '';
  let scanned = 0;
  let pendingCR = false;
  return (chunk) => {
    // Normalize CRLF/CR to LF, including a CR at the end of one chunk followed by LF at the start of the next.
    let text = chunk;
    if (pendingCR && text.startsWith('\n')) text = text.slice(1);
    pendingCR = text.endsWith('\r');
    buf += text.replace(/\r\n?/g, '\n');
    for (;;) {
      const i = buf.indexOf('\n\n', Math.max(0, scanned - 1));
      if (i < 0) {
        scanned = buf.length;
        if (buf.length > maxMessage) throw new Error('SSE message too large');
        return;
      }
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      scanned = 0;
      let event = 'message';
      const data: string[] = [];
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
      if (event === 'message' && data.length) onData(data.join('\n'));
    }
  };
}

export type PeerFollower = { status(): PeerStatus; close(): void };

/** Follows one teammate's stream with reconnects (1 s → 30 s backoff; 60 s after a rejected token). */
export function followPeer(peer: TeamPeer, onEvent: (ev: AgentEvent) => void, deps: { fetch?: typeof fetch } = {}): PeerFollower {
  const doFetch = deps.fetch ?? fetch;
  const status: PeerStatus = { handle: peer.handle, url: peer.url, state: 'connecting' };
  const seen = new Set<string>();
  let ac: AbortController | null = null;
  let timer: NodeJS.Timeout | null = null;
  let closed = false;
  let backoff = 1_000;

  const retry = (ms: number): void => {
    if (closed) return;
    timer = setTimeout(() => void connect(), ms);
    timer.unref();
  };

  const connect = async (): Promise<void> => {
    if (closed) return;
    ac = new AbortController();
    try {
      const res = await doFetch(`${peer.url}/api/team/stream`, {
        headers: { authorization: `Bearer ${peer.token}`, accept: 'text/event-stream' },
        signal: ac.signal,
      });
      if (res.status === 401 || res.status === 429) {
        Object.assign(status, { state: 'unauthorized', error: `HTTP ${res.status}` });
        return retry(60_000);
      }
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      Object.assign(status, { state: 'live', error: undefined });
      backoff = 1_000;
      let windowStart = Date.now();
      let inWindow = 0;
      const parse = createSseParser((data) => {
        const now = Date.now();
        if (now - windowStart >= 1_000) { windowStart = now; inWindow = 0; }
        if (++inWindow > MAX_EVENTS_PER_SECOND) return; // flood: drop
        let raw: unknown;
        try { raw = JSON.parse(data); } catch { return; }
        const ev = fromPeerEvent(raw, peer.handle);
        if (!ev || seen.has(ev.id)) return;
        seen.add(ev.id);
        if (seen.size > 5_000) seen.delete(seen.values().next().value as string);
        status.lastEventAt = ev.ts;
        onEvent(ev);
      });
      const decoder = new TextDecoder();
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) parse(decoder.decode(chunk, { stream: true }));
      throw new Error('stream ended');
    } catch (err) {
      ac?.abort(); // e.g. the parser rejected an oversized message: drop the socket, not just the loop
      if (closed) return;
      Object.assign(status, { state: 'offline', error: (err as Error).message });
      retry(backoff);
      backoff = Math.min(backoff * 2, 30_000);
    }
  };

  void connect();
  return {
    status: () => ({ ...status }),
    close() {
      closed = true;
      if (timer) clearTimeout(timer);
      ac?.abort();
    },
  };
}
