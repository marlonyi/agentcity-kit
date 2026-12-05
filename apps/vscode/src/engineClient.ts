/**
 * Client of the local AgentCity engine (HTTP + WebSocket /ws). Pure Node: no `vscode` import, so it is unit-testable.
 * Never sends anything outside 127.0.0.1. Never decides approvals on its own: decide() is only called from user actions.
 */
import WebSocket from 'ws';
import type {
  ApprovalDecision, ControlCommand, FileChange, HealthResponse, Lesson, PendingApproval, PreToolRequest, PreToolResponse,
  ServerMessage, SessionSummary, AgentEvent,
} from '@agent-city/spec';

export const HOST = '127.0.0.1';
export const RECONNECT_MS = 3000;

export type EngineClientOptions = {
  port: number;
  /** Request timeout for normal calls (ms). */
  timeoutMs?: number;
  reconnectMs?: number;
  fetchImpl?: typeof fetch;
};

type Listener = (msg: ServerMessage) => void;
type StatusListener = (connected: boolean) => void;

export class EngineClient {
  readonly port: number;
  private readonly timeoutMs: number;
  private readonly reconnectMs: number;
  private readonly fetchImpl: typeof fetch;
  private ws: WebSocket | undefined;
  private timer: NodeJS.Timeout | undefined;
  private stopped = true;
  private connected = false;
  private readonly listeners = new Set<Listener>();
  private readonly statusListeners = new Set<StatusListener>();

  constructor(opts: EngineClientOptions) {
    this.port = opts.port;
    this.timeoutMs = opts.timeoutMs ?? 3000;
    this.reconnectMs = opts.reconnectMs ?? RECONNECT_MS;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  get baseUrl(): string {
    return `http://${HOST}:${this.port}`;
  }

  get isConnected(): boolean {
    return this.connected;
  }

  onMessage(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  onStatus(l: StatusListener): () => void {
    this.statusListeners.add(l);
    return () => this.statusListeners.delete(l);
  }

  /** Connects to /ws and keeps reconnecting until stop(). */
  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    const ws = this.ws;
    this.ws = undefined;
    if (ws) {
      ws.removeAllListeners();
      ws.on('error', () => undefined);
      ws.terminate();
    }
    this.setConnected(false);
  }

  private connect(): void {
    if (this.stopped) return;
    const ws = new WebSocket(`ws://${HOST}:${this.port}/ws`);
    this.ws = ws;
    ws.on('open', () => this.setConnected(true));
    ws.on('message', (data) => {
      const msg = parseServerMessage(data.toString());
      if (msg) for (const l of this.listeners) l(msg);
    });
    ws.on('error', () => undefined);
    ws.on('close', () => {
      if (this.ws !== ws) return;
      this.ws = undefined;
      this.setConnected(false);
      if (!this.stopped) this.timer = setTimeout(() => this.connect(), this.reconnectMs);
    });
  }

  private setConnected(c: boolean): void {
    if (this.connected === c) return;
    this.connected = c;
    for (const l of this.statusListeners) l(c);
  }

  private async request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal, timeoutMs = this.timeoutMs): Promise<T> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const onAbort = () => ctrl.abort();
    signal?.addEventListener('abort', onAbort);
    try {
      const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers: body === undefined ? undefined : { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new EngineHttpError(res.status, `${method} ${path} -> ${res.status}`);
      return (await res.json()) as T;
    } finally {
      clearTimeout(t);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  health(): Promise<HealthResponse> { return this.request('GET', '/health', undefined, undefined, 1000); }
  approvals(): Promise<PendingApproval[]> { return this.request('GET', '/approvals'); }
  sessions(): Promise<SessionSummary[]> { return this.request('GET', '/sessions'); }
  sessionFiles(id: string): Promise<FileChange[]> { return this.request('GET', `/sessions/${encodeURIComponent(id)}/files`); }

  decide(requestId: string, decision: ApprovalDecision): Promise<{ ok: true }> {
    return this.request('POST', `/approvals/${encodeURIComponent(requestId)}`, decision);
  }

  control(sessionId: string, command: ControlCommand): Promise<{ ok: true }> {
    return this.request('POST', `/sessions/${encodeURIComponent(sessionId)}/control`, command);
  }

  lessons(q: string, project?: string): Promise<Lesson[]> {
    const p = new URLSearchParams({ q });
    if (project) p.set('project', project);
    return this.request('GET', `/lessons?${p.toString()}`);
  }

  /** Blocks until the engine (policy or human) decides. */
  preTool(event: AgentEvent, signal?: AbortSignal, timeoutMs = 5 * 60_000 + 5000, requireHuman = false): Promise<PreToolResponse> {
    const body: PreToolRequest = requireHuman ? { event, requireHuman: true } : { event };
    return this.request('POST', '/hooks/pre-tool', body, signal, timeoutMs);
  }
}

export class EngineHttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const KNOWN = new Set(['hello', 'event', 'approval.pending', 'approval.resolved', 'session.update']);

export function parseServerMessage(raw: string): ServerMessage | undefined {
  try {
    const m = JSON.parse(raw) as { type?: unknown };
    if (m && typeof m === 'object' && typeof m.type === 'string' && KNOWN.has(m.type)) return m as ServerMessage;
  } catch {
    /* ignore malformed frames */
  }
  return undefined;
}
