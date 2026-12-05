import {
  createEvent, categorize, engineUrl, newId, APPROVAL_TIMEOUT_MS,
  type AgentEvent, type Lesson, type LessonInput, type NewEvent, type PlanNode, type PreToolRequest, type PreToolResponse, type StepCategory,
} from '@agent-city/spec';

export type AgentCityOptions = {
  /** Origin tool name, e.g. 'my-agent'. */
  tool: string;
  toolVersion?: string;
  sessionId?: string;
  agentId?: string;
  role?: string;
  model?: string;
  project?: string;
  cwd?: string;
  /** Engine base URL. Defaults to engineUrl() (127.0.0.1:AGENTCITY_PORT). */
  url?: string;
  /** Batch flush interval (ms). Default 200. */
  flushIntervalMs?: number;
  /** Max events per batch before an immediate flush. Default 50. */
  maxBatch?: number;
  /** Timeout for fire-and-forget requests (ms). Default 1000. */
  requestTimeoutMs?: number;
  /** Timeout to detect an unreachable engine before an approval (ms). Default 300. */
  connectTimeoutMs?: number;
  /** Decision when the engine is unreachable. Default true => 'allow'. */
  failOpen?: boolean;
  /** Custom fetch (tests). */
  fetch?: typeof fetch;
};

export type StepOptions = { target?: string; category?: StepCategory; summary?: string; reversible?: boolean };
export type ApprovalInput = { action: string; target?: string; category?: StepCategory; reason?: string };
export type MetricInput = { name: string; value: number; unit?: string };

export type AgentCity = {
  readonly sessionId: string;
  readonly agentId: string;
  sessionStart(): void;
  sessionEnd(): Promise<void>;
  step<T>(action: string, opts: StepOptions, fn: () => T | Promise<T>): Promise<T>;
  requestApproval(input: ApprovalInput): Promise<'allow' | 'deny'>;
  plan(nodes: PlanNode[]): void;
  lesson: {
    recall(query: string, project?: string): Promise<Lesson[]>;
    write(input: Omit<LessonInput, 'source'>): Promise<Lesson | { error: string }>;
  };
  handoff(toAgentId: string, summary?: string): void;
  metric(m: MetricInput): void;
  /** Low-level: queue any event kind. */
  emit(kind: string, extra?: Record<string, unknown>): AgentEvent;
  flush(): Promise<void>;
  /** Events buffered but not yet sent. */
  pending(): number;
};

export function createAgentCity(opts: AgentCityOptions): AgentCity {
  const base = (opts.url ?? engineUrl()).replace(/\/$/, '');
  const doFetch = opts.fetch ?? globalThis.fetch;
  const sessionId = opts.sessionId ?? newId();
  const agentId = opts.agentId ?? 'main';
  const flushMs = opts.flushIntervalMs ?? 200;
  const maxBatch = opts.maxBatch ?? 50;
  const reqTimeout = opts.requestTimeoutMs ?? 1000;
  const connTimeout = opts.connectTimeoutMs ?? 300;
  const fallback: 'allow' | 'deny' = (opts.failOpen ?? true) ? 'allow' : 'deny';

  let queue: AgentEvent[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inflight: Promise<void> = Promise.resolve();

  async function request(path: string, init: RequestInit, timeoutMs: number): Promise<Response | undefined> {
    try {
      return await doFetch(base + path, {
        ...init,
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      return undefined;
    }
  }

  function build(kind: string, extra: Record<string, unknown> = {}): AgentEvent {
    return createEvent({
      kind,
      source: { tool: opts.tool, ...(opts.toolVersion ? { version: opts.toolVersion } : {}) },
      session: { id: sessionId, ...(opts.project ? { project: opts.project } : {}), ...(opts.cwd ? { cwd: opts.cwd } : {}) },
      agent: { id: agentId, ...(opts.role ? { role: opts.role } : {}), ...(opts.model ? { model: opts.model } : {}) },
      ...extra,
    } as NewEvent);
  }

  function emit(kind: string, extra: Record<string, unknown> = {}): AgentEvent {
    const ev = build(kind, extra);
    queue.push(ev);
    if (queue.length >= maxBatch) void flush();
    else if (!timer) {
      timer = setTimeout(() => void flush(), flushMs);
      timer.unref?.();
    }
    return ev;
  }

  function flush(): Promise<void> {
    if (timer) { clearTimeout(timer); timer = undefined; }
    const batch = queue;
    queue = [];
    if (batch.length > 0) {
      inflight = inflight.then(async () => {
        await request('/events', { method: 'POST', body: JSON.stringify(batch) }, reqTimeout);
      });
    }
    return inflight;
  }

  async function step<T>(action: string, so: StepOptions, fn: () => T | Promise<T>): Promise<T> {
    const id = newId();
    const baseStep = {
      id, action, category: so.category ?? categorize(action),
      ...(so.target ? { target: so.target } : {}),
      ...(so.reversible !== undefined ? { reversible: so.reversible } : {}),
    };
    emit('step.start', { step: baseStep });
    const t0 = performance.now();
    try {
      const r = await fn();
      emit('step.end', { step: { ...baseStep, status: 'ok', durationMs: Math.round(performance.now() - t0), ...(so.summary ? { summary: so.summary } : {}) } });
      return r;
    } catch (err) {
      const summary = err instanceof Error ? err.message : String(err);
      emit('step.end', { step: { ...baseStep, status: 'error', durationMs: Math.round(performance.now() - t0), summary } });
      throw err;
    }
  }

  async function requestApproval(input: ApprovalInput): Promise<'allow' | 'deny'> {
    const ev = build('approval.request', {
      step: { action: input.action, category: input.category ?? categorize(input.action), ...(input.target ? { target: input.target } : {}) },
      approval: { requestId: newId(), ...(input.reason ? { reason: input.reason } : {}) },
    });
    // Probe reachability quickly, then wait (long) for a human decision.
    const health = await request('/health', { method: 'GET' }, connTimeout);
    if (!health?.ok) return fallback;
    // From here the engine is up: a cut, timeout or garbage reply is NOT "engine down", so it denies (never fail open
    // mid-request). requireHuman (protocol 0.4) makes the engine ask a human even if a policy would allow.
    const body: PreToolRequest = { event: ev, requireHuman: true };
    const res = await request('/hooks/pre-tool', { method: 'POST', body: JSON.stringify(body) }, APPROVAL_TIMEOUT_MS + 5_000);
    if (!res?.ok) return 'deny';
    try {
      const out = (await res.json()) as PreToolResponse;
      return out.decision === 'deny' || out.decision === 'allow' ? out.decision : 'deny';
    } catch {
      return 'deny';
    }
  }

  const lesson: AgentCity['lesson'] = {
    async recall(query, project) {
      const qs = new URLSearchParams({ q: query });
      const p = project ?? opts.project;
      if (p) qs.set('project', p);
      const res = await request(`/lessons?${qs}`, { method: 'GET' }, reqTimeout);
      if (!res?.ok) return [];
      try {
        const lessons = (await res.json()) as Lesson[];
        if (lessons[0]) emit('lesson.recall', { lesson: { id: lessons[0].id, text: lessons[0].text, score: lessons[0].score } });
        return lessons;
      } catch { return []; }
    },
    async write(input) {
      if (input.verified !== true) return { error: 'Only verified lessons (tests passed) are stored / Solo se guardan lecciones verificadas' };
      const p = input.project ?? opts.project;
      const body: LessonInput = { ...input, ...(p ? { project: p } : {}), source: { tool: opts.tool, sessionId, agentId } };
      const res = await request('/lessons', { method: 'POST', body: JSON.stringify(body) }, reqTimeout);
      if (!res) return { error: 'AgentCity engine unreachable' };
      try {
        const out = (await res.json()) as Lesson | { error: string };
        if ('id' in out) emit('lesson.write', { lesson: { id: out.id, text: out.text, evidence: out.evidence, score: out.score } });
        return out;
      } catch { return { error: `Engine responded ${res.status}` }; }
    },
  };

  return {
    sessionId,
    agentId,
    sessionStart: () => void emit('session.start'),
    async sessionEnd() { emit('session.end'); await flush(); },
    step,
    requestApproval,
    plan: (nodes) => void emit('plan.update', { plan: { nodes } }),
    lesson,
    handoff: (toAgentId, summary) => void emit('handoff', { handoff: { toAgentId, ...(summary ? { summary } : {}) } }),
    metric: (m) => void emit('metric', { metric: m }),
    emit,
    flush,
    pending: () => queue.length,
  };
}
