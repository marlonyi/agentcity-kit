import type {
  ApprovalDecision, Checkpoint, ClientMessage, ControlCommand, FileChange, ForkRequest, ForkResult, IntegrationConfig, IntegrationId,
  IntegrationStatus, Lesson, LessonInput, RewindRequest, RewindResult, ServerMessage, SessionSummary,
} from '@agent-city/spec';
import { DEFAULT_HOST, DEFAULT_PORT } from '@agent-city/spec';
import { agentCityStore, type AgentCityStore } from './store.js';

/** Minimal WebSocket surface we rely on (browser, Node 22 global, or a fake in tests). */
export interface WebSocketLike {
  readyState: number;
  send(data: string): void;
  close(): void;
  onopen: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
}
export type WebSocketFactory = (url: string) => WebSocketLike;

export interface EngineClient {
  readonly url: string;
  decideApproval(requestId: string, decision: ApprovalDecision): Promise<void>;
  sendControl(sessionId: string, command: ControlCommand): Promise<void>;
  /** Loads a full session replay into the store. */
  loadSession(sessionId: string): Promise<void>;
  /** GET /sessions (optional so older/fake clients keep working). */
  listSessions?(): Promise<SessionSummary[]>;
  /** GET /lessons?q=&project= */
  listLessons?(q?: string, project?: string): Promise<Lesson[]>;
  /** POST /lessons (the engine rejects unverified lessons). Throws with the engine error message. */
  addLesson?(input: LessonInput): Promise<Lesson>;
  /** POST /lessons/:id/feedback */
  lessonFeedback?(id: string, helped: boolean): Promise<Lesson>;
  /** PATCH /lessons/:id {text?, tags?, project?} (protocol 0.3). Evidence and verified never change. */
  updateLesson?(id: string, patch: import('@agent-city/spec').LessonPatch): Promise<Lesson>;
  /** DELETE /lessons/:id (protocol 0.3). Hard delete. */
  deleteLesson?(id: string): Promise<void>;
  /** GET /lessons/proposals: lessons the engine proposes from observed fail -> fix -> pass. */
  listProposals?(): Promise<import('./memory.js').LessonProposal[]>;
  /** POST /lessons/proposals/:id/accept {text?}: saves it as a lesson (the person may rewrite the text). */
  acceptProposal?(id: string, text?: string): Promise<Lesson>;
  /** DELETE /lessons/proposals/:id */
  discardProposal?(id: string): Promise<void>;
  /** GET /memory/impact: sessions with memory vs without (tokens, failed tests, steps). */
  memoryImpact?(): Promise<import('./memory.js').MemoryImpact>;
  /** GET /learning/config: autonomous verified learning mode. */
  getLearningConfig?(): Promise<{ autoLearn: boolean }>;
  /** PUT /learning/config */
  setLearningConfig?(cfg: { autoLearn: boolean }): Promise<{ autoLearn: boolean }>;
  /** GET /policies */
  listPolicies?(): Promise<import('@agent-city/spec').Policy[]>;
  /** PUT /policies */
  savePolicies?(policies: import('@agent-city/spec').Policy[]): Promise<{ ok: true }>;
  /** GET /budget */
  getBudget?(): Promise<{ sessionTokens: number | null; setAt: string | null }>;
  /** PUT /budget */
  setBudget?(sessionTokens: number | null): Promise<{ sessionTokens: number | null; setAt: string | null }>;
  /** GET /sessions/:id/files (protocol 0.2). */
  listFiles?(sessionId: string): Promise<FileChange[]>;
  /** GET /sessions/:id/checkpoints (protocol 0.2). */
  listCheckpoints?(sessionId: string): Promise<Checkpoint[]>;
  /** POST /sessions/:id/rewind. The session must be paused (409 otherwise). */
  rewind?(sessionId: string, req: RewindRequest): Promise<RewindResult>;
  /** POST /sessions/:id/fork. Git repos only (409 otherwise). */
  fork?(sessionId: string, req: ForkRequest): Promise<ForkResult>;
  /** GET /integrations */
  listIntegrations?(): Promise<IntegrationStatus[]>;
  /** PUT /integrations/:id */
  putIntegration?(id: IntegrationId, config: IntegrationConfig): Promise<IntegrationStatus>;
  /** POST /sessions/:id/export/otel */
  exportOtel?(sessionId: string, endpoint?: string): Promise<{ spans: number }>;
  /** POST /sessions/:id/share/github {pr} (protocol 0.2; 404 = not available). */
  shareGithub?(sessionId: string, req: ShareGithubRequest): Promise<ShareGithubResult>;
  close(): void;
}

export type ShareGithubRequest = { pr: number };
export type ShareGithubResult = { ok: true; url?: string };

/** HTTP error from the engine, keeping the status (409 = not paused / not a git repo, 404 = not available). */
export class EngineError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'EngineError';
    this.status = status;
  }
}

export type ConnectOptions = {
  store?: AgentCityStore;
  WebSocket?: WebSocketFactory;
  fetch?: typeof fetch;
  /** Backoff: min(maxDelayMs, baseDelayMs * 2^attempt). */
  baseDelayMs?: number;
  maxDelayMs?: number;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (h: unknown) => void;
};

/** Resolves the engine base URL: explicit > same origin (served by engine) > default local port. */
export function resolveEngineUrl(url?: string): string {
  if (url) return url.replace(/\/$/, '');
  const loc = (globalThis as { location?: { protocol: string; host: string } }).location;
  if (loc && /^https?:$/.test(loc.protocol)) return `${loc.protocol}//${loc.host}`;
  return `http://${DEFAULT_HOST}:${DEFAULT_PORT}`;
}

export function wsUrl(base: string): string {
  return base.replace(/^http/, 'ws').replace(/\/$/, '') + '/ws';
}

export function backoffDelay(attempt: number, base = 500, max = 15_000): number {
  return Math.min(max, base * 2 ** Math.max(0, attempt));
}

const OPEN = 1;

let current: EngineClient | undefined;

export function connectEngine(url?: string, opts: ConnectOptions = {}): EngineClient {
  const store = opts.store ?? agentCityStore;
  const base = resolveEngineUrl(url);
  const target = wsUrl(base);
  const makeWs: WebSocketFactory = opts.WebSocket ??
    ((u) => new (globalThis as unknown as { WebSocket: new (u: string) => WebSocketLike }).WebSocket(u));
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => globalThis.fetch(...a));
  const st = opts.setTimeout ?? ((fn, ms) => globalThis.setTimeout(fn, ms));
  const ct = opts.clearTimeout ?? ((h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>));
  let ws: WebSocketLike | undefined;
  let timer: unknown;
  let closed = false;
  let attempts = 0;

  const open = () => {
    if (closed) return;
    store.getState().setConnection({ status: 'connecting', url: base, attempts, retryInMs: undefined });
    let sock: WebSocketLike;
    try {
      sock = makeWs(target);
    } catch {
      scheduleRetry();
      return;
    }
    ws = sock;
    sock.onopen = () => {
      attempts = 0;
      store.getState().setConnection({ status: 'open', attempts: 0, retryInMs: undefined });
    };
    sock.onmessage = (ev) => {
      try {
        const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data)) as ServerMessage;
        if (msg && typeof msg === 'object') store.getState().dispatch(msg);
      } catch {
        /* ignore malformed frames: never break the UI */
      }
    };
    sock.onerror = () => { /* onclose follows */ };
    sock.onclose = () => {
      if (ws !== sock) return;
      ws = undefined;
      scheduleRetry();
    };
  };

  const scheduleRetry = () => {
    if (closed) return;
    const delay = backoffDelay(attempts, opts.baseDelayMs, opts.maxDelayMs);
    attempts++;
    store.getState().setConnection({ status: 'closed', attempts, retryInMs: delay });
    timer = st(open, delay);
  };

  const send = (msg: ClientMessage): boolean => {
    if (ws && ws.readyState === OPEN) {
      ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  };

  const post = async (path: string, body: unknown) => {
    await doFetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  };

  const json = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const res = await doFetch(`${base}${path}`, init);
    const body = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new EngineError(body?.error ?? `HTTP ${res.status}`, res.status);
    return body;
  };
  const postJson = <T>(path: string, body: unknown) =>
    json<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  const client: EngineClient = {
    url: base,
    listSessions: () => json<SessionSummary[]>('/sessions'),
    listLessons(q, project) {
      const qs = new URLSearchParams();
      if (q) qs.set('q', q);
      if (project) qs.set('project', project);
      const s = qs.toString();
      return json<Lesson[]>(`/lessons${s ? `?${s}` : ''}`);
    },
    addLesson: (input) => postJson<Lesson>('/lessons', input),
    lessonFeedback: (id, helped) => postJson<Lesson>(`/lessons/${encodeURIComponent(id)}/feedback`, { helped }),
    updateLesson: (id, patch) => json<Lesson>(`/lessons/${encodeURIComponent(id)}`,
      { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch) }),
    deleteLesson: async (id) => { await json<{ ok: true }>(`/lessons/${encodeURIComponent(id)}`, { method: 'DELETE' }); },
    listProposals: () => json('/lessons/proposals'),
    acceptProposal: (id, text) => postJson<Lesson>(`/lessons/proposals/${encodeURIComponent(id)}/accept`, text ? { text } : {}),
    discardProposal: async (id) => { await json<{ ok: true }>(`/lessons/proposals/${encodeURIComponent(id)}`, { method: 'DELETE' }); },
    memoryImpact: () => json('/memory/impact'),
    getLearningConfig: () => json<{ autoLearn: boolean }>('/learning/config'),
    setLearningConfig: (cfg) => json<{ autoLearn: boolean }>('/learning/config',
      { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cfg) }),
    listPolicies: () => json<import('@agent-city/spec').Policy[]>('/policies'),
    savePolicies: (list) => json<{ ok: true }>('/policies',
      { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(list) }),
    getBudget: () => json<{ sessionTokens: number | null; setAt: string | null }>('/budget'),
    setBudget: (sessionTokens) => json<{ sessionTokens: number | null; setAt: string | null }>('/budget',
      { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionTokens }) }),
    listFiles: (sid) => json<FileChange[]>(`/sessions/${encodeURIComponent(sid)}/files`),
    listCheckpoints: (sid) => json<Checkpoint[]>(`/sessions/${encodeURIComponent(sid)}/checkpoints`),
    rewind: (sid, req) => postJson<RewindResult>(`/sessions/${encodeURIComponent(sid)}/rewind`, req),
    fork: (sid, req) => postJson<ForkResult>(`/sessions/${encodeURIComponent(sid)}/fork`, req),
    listIntegrations: () => json<IntegrationStatus[]>('/integrations'),
    putIntegration: (id, config) => json<IntegrationStatus>(`/integrations/${encodeURIComponent(id)}`,
      { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(config) }),
    exportOtel: (sid, endpoint) => postJson<{ spans: number }>(`/sessions/${encodeURIComponent(sid)}/export/otel`, endpoint ? { endpoint } : {}),
    shareGithub: (sid, req) => postJson<ShareGithubResult>(`/sessions/${encodeURIComponent(sid)}/share/github`, req),
    async decideApproval(requestId, decision) {
      if (!send({ type: 'approval.decide', requestId, decision })) await post(`/approvals/${encodeURIComponent(requestId)}`, decision);
    },
    async sendControl(sessionId, command) {
      if (!send({ type: 'control', sessionId, command })) await post(`/sessions/${encodeURIComponent(sessionId)}/control`, command);
    },
    async loadSession(sessionId) {
      const res = await doFetch(`${base}/sessions/${encodeURIComponent(sessionId)}/events`);
      if (res.ok) store.getState().loadEvents(sessionId, (await res.json()) as never);
    },
    close() {
      closed = true;
      if (timer !== undefined) ct(timer);
      const s = ws;
      ws = undefined;
      s?.close();
      store.getState().setConnection({ status: 'closed', retryInMs: undefined });
      if (current === client) current = undefined;
    },
  };
  current = client;
  open();
  return client;
}

export function setCurrentClient(c: EngineClient | undefined): void {
  current = c;
}
export function getCurrentClient(): EngineClient | undefined {
  return current;
}

/** Uses the most recent client (connectEngine or demo). No-op if none. */
export async function decideApproval(requestId: string, decision: ApprovalDecision | 'allow' | 'deny'): Promise<void> {
  const d = typeof decision === 'string' ? { decision, by: 'ui' } : decision;
  await current?.decideApproval(requestId, d);
}
export async function sendControl(sessionId: string, command: ControlCommand | 'pause' | 'resume'): Promise<void> {
  await current?.sendControl(sessionId, typeof command === 'string' ? { type: command } : command);
}
