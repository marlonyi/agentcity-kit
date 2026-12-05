import type { AgentEvent, Checkpoint, FileChange, IntegrationStatus, Lesson, PendingApproval, PlanNode, SessionSummary, StepCategory } from '@agent-city/spec';
import { SPEC_VERSION } from '@agent-city/spec';
import { agentCityStore, type AgentCityStore } from './store.js';
import { EngineError, setCurrentClient, type EngineClient } from './connection.js';
import { defaultIntegrations, filesAffectedByRewind } from './observatory.js';

const SESSION = 'demo-session';
const base = { v: SPEC_VERSION, source: { tool: 'claude-code', version: 'demo' }, session: { id: SESSION, project: 'shop-api', cwd: '~/code/shop-api' } };

type Draft = Omit<AgentEvent, 'v' | 'id' | 'ts' | 'source' | 'session'>;
export type DemoStep = { delayMs: number; event?: Draft; gate?: { requestId: string; reason: string; policyId: string } };

const director = { id: 'director', role: 'director', model: 'claude-opus-5-5' };
const coder = { id: 'coder-1', role: 'coder', model: 'claude-opus-5-5', parentId: 'director' };
const tester = { id: 'tester-1', role: 'tester', model: 'claude-opus-5-5', parentId: 'director' };

const plan = (states: Record<string, PlanNode['state']>): PlanNode[] => [
  { id: 'goal', label: 'Fix checkout rounding bug', state: states.goal ?? 'active', confidence: 0.8 },
  { id: 'find', parentId: 'goal', label: 'Locate price calculation', state: states.find ?? 'pending', confidence: 0.9 },
  { id: 'patch', parentId: 'goal', label: 'Patch rounding in cart.ts', state: states.patch ?? 'pending', confidence: 0.7, reversible: true },
  { id: 'refactor', parentId: 'goal', label: 'Refactor whole pricing module', state: states.refactor ?? 'pending', confidence: 0.3 },
  { id: 'tests', parentId: 'goal', label: 'Run test suite', state: states.tests ?? 'pending', confidence: 0.85 },
];

const step = (agent: Draft['agent'], kind: 'step.start' | 'step.end', action: string, category: StepCategory | string, target?: string, extra: Partial<NonNullable<Draft['step']>> = {}): Draft =>
  ({ agent, kind, step: { action, category: category as StepCategory, target, ...extra } });

/** Scripted example session used by `?demo=1` and the TUI demo. */
export const DEMO_SCRIPT: DemoStep[] = [
  { delayMs: 0, event: { agent: director, kind: 'session.start' } },
  { delayMs: 600, event: { agent: director, kind: 'plan.update', plan: { nodes: plan({}) } } },
  { delayMs: 700, event: step(director, 'step.start', 'Task', 'communicate', 'coder-1: find the bug') },
  { delayMs: 300, event: { agent: director, kind: 'handoff', step: { action: 'Task', category: 'communicate', summary: 'Delegated to coder-1' } } },
  { delayMs: 200, event: step(director, 'step.end', 'Task', 'communicate', undefined, { status: 'ok', durationMs: 500 }) },
  { delayMs: 400, event: { agent: coder, kind: 'lesson.recall', lesson: { id: 'l1', text: 'Use integer cents for money', score: 0.92 } } },
  { delayMs: 500, event: step(coder, 'step.start', 'Grep', 'search', 'roundPrice') },
  { delayMs: 900, event: step(coder, 'step.end', 'Grep', 'search', 'roundPrice', { status: 'ok', durationMs: 900, summary: '3 matches' }) },
  { delayMs: 300, event: { agent: director, kind: 'plan.update', plan: { nodes: plan({ find: 'active' }) } } },
  { delayMs: 400, event: step(coder, 'step.start', 'Read', 'read', 'src/cart.ts') },
  { delayMs: 800, event: step(coder, 'step.end', 'Read', 'read', 'src/cart.ts', { status: 'ok', durationMs: 800 }) },
  { delayMs: 300, event: { agent: director, kind: 'plan.update', plan: { nodes: plan({ find: 'done', patch: 'active' }) } } },
  { delayMs: 400, event: step(coder, 'step.start', 'Edit', 'write', 'src/cart.ts', { reversible: true, confidence: 0.7 }) },
  { delayMs: 1100, event: step(coder, 'step.end', 'Edit', 'write', 'src/cart.ts', { status: 'ok', durationMs: 1100, summary: 'Math.round on cents' }) },
  { delayMs: 500, event: step(coder, 'step.start', 'Bash', 'execute', 'rm -rf node_modules && npm install') },
  { delayMs: 300, gate: { requestId: 'demo-approval-1', reason: 'Destructive shell command (rm -rf) requires approval', policyId: 'ask-destructive' } },
  { delayMs: 400, event: step(coder, 'step.end', 'Bash', 'execute', undefined, { durationMs: 2000 }) },
  { delayMs: 300, event: { agent: director, kind: 'plan.update', plan: { nodes: plan({ find: 'done', patch: 'done', tests: 'active' }) } } },
  { delayMs: 400, event: step(tester, 'step.start', 'Bash', 'test', 'pnpm test') },
  { delayMs: 1500, event: step(tester, 'step.end', 'Bash', 'test', 'pnpm test', { status: 'error', durationMs: 1500, summary: '1 failing: cart totals' }) },
  { delayMs: 500, event: step(coder, 'step.start', 'Edit', 'write', 'src/cart.ts') },
  { delayMs: 700, event: step(coder, 'step.end', 'Edit', 'write', 'src/cart.ts', { status: 'ok', durationMs: 700 }) },
  { delayMs: 300, event: step(tester, 'step.start', 'Bash', 'test', 'pnpm test') },
  { delayMs: 1300, event: step(tester, 'step.end', 'Bash', 'test', 'pnpm test', { status: 'ok', durationMs: 1300, summary: '42 passed' }) },
  { delayMs: 300, event: step(coder, 'step.start', 'Teleport', 'quantum', 'unknown tool') },
  { delayMs: 400, event: step(coder, 'step.end', 'Teleport', 'quantum', undefined, { status: 'ok', durationMs: 400 }) },
  { delayMs: 300, event: { agent: tester, kind: 'lesson.write', lesson: { id: 'l2', text: 'Round only at the end, in cents', evidence: 'pnpm test: 42 passed', score: 0.8 } } },
  { delayMs: 300, event: { agent: director, kind: 'plan.update', plan: { nodes: plan({ goal: 'done', find: 'done', patch: 'done', tests: 'done' }) } } },
  { delayMs: 600, event: { agent: director, kind: 'session.end' } },
];

const t0 = Date.parse('2026-01-01T10:00:00.000Z');
/** Builds the whole demo instantly as concrete events (approval auto-allowed). Useful for tests/static renders. */
export function demoEvents(): AgentEvent[] {
  let t = t0;
  const out: AgentEvent[] = [];
  DEMO_SCRIPT.forEach((s, i) => {
    t += s.delayMs;
    const ts = new Date(t).toISOString();
    if (s.event) out.push({ ...base, ...s.event, id: `demo-${String(i).padStart(3, '0')}`, ts } as AgentEvent);
    if (s.gate) {
      out.push({ ...base, agent: coder, kind: 'approval.request', id: `demo-${String(i).padStart(3, '0')}a`, ts, approval: { requestId: s.gate.requestId, reason: s.gate.reason }, step: { action: 'Bash', category: 'execute', target: 'rm -rf node_modules && npm install' } } as AgentEvent);
      out.push({ ...base, agent: coder, kind: 'approval.result', id: `demo-${String(i).padStart(3, '0')}b`, ts, approval: { requestId: s.gate.requestId, decision: 'allow', by: 'demo' } } as AgentEvent);
    }
  });
  return out;
}

export const DEMO_PAST_SESSION = 'demo-yesterday';

/** A finished session from "yesterday": same task, without memory, where cart.ts and the tests failed first. */
export function demoPastEvents(): AgentEvent[] {
  let firstEdit = true;
  return demoEvents()
    .filter((e) => e.kind !== 'lesson.recall' && e.kind !== 'lesson.write')
    .map((e) => {
      const out = { ...e, id: `past-${e.id}`, ts: new Date(Date.parse(e.ts) - 86_400_000).toISOString(), session: { ...e.session, id: DEMO_PAST_SESSION } } as AgentEvent;
      if (e.kind === 'step.end' && e.step?.action === 'Edit' && firstEdit) {
        firstEdit = false;
        out.step = { ...e.step, status: 'error', summary: 'Type error: float in cents', costUsd: 0.012 };
      } else if (e.kind === 'step.end' && e.step) out.step = { ...e.step, costUsd: 0.004 };
      return out;
    });
}

export function demoPastSummary(): SessionSummary {
  const evs = demoPastEvents();
  return {
    id: DEMO_PAST_SESSION, tool: 'claude-code', project: 'shop-api', cwd: '~/code/shop-api',
    startedAt: evs[0]!.ts, lastEventAt: evs.at(-1)!.ts, endedAt: evs.at(-1)!.ts, eventCount: evs.length,
    agents: [...new Set(evs.map((e) => e.agent.id))],
  };
}

export function demoLessons(): Lesson[] {
  const at = '2026-01-01T09:00:00.000Z';
  return [
    { id: 'l1', text: 'Use integer cents for money', project: 'shop-api', tags: ['money'], source: { tool: 'claude-code', sessionId: DEMO_PAST_SESSION, agentId: 'tester-1' },
      evidence: 'pnpm test -- cart: 42 passed, 0 failed', verified: true, score: 4, uses: 6, createdAt: at, updatedAt: at },
    { id: 'l3', text: 'Run pnpm install --frozen-lockfile instead of deleting node_modules', project: 'shop-api', tags: ['deps'], source: { tool: 'cursor', sessionId: 'cursor-42' },
      evidence: 'CI job install+test green (run #318)', verified: true, score: 2, uses: 3, createdAt: at, updatedAt: at },
    { id: 'l4', text: 'Mock the clock in checkout tests (vi.useFakeTimers)', tags: ['tests'], source: { tool: 'codex' },
      evidence: 'vitest run checkout.test.ts: 12 passed', verified: true, score: 1, uses: 1, createdAt: at, updatedAt: at },
  ];
}

const CART_V0 = `export type Item = { price: number; qty: number };

export function roundPrice(n: number): number {
  return Math.round(n * 100) / 100;
}

export function total(items: Item[]): number {
  let sum = 0;
  for (const it of items) sum += roundPrice(it.price) * it.qty;
  return sum;
}
`;
const CART_V1 = `export type Item = { price: number; qty: number };

/** Prices travel as integer cents. */
export function toCents(n: number): number {
  return Math.round(n * 100);
}

export function total(items: Item[]): number {
  let cents = 0;
  for (const it of items) cents += toCents(it.price) * it.qty;
  return cents / 100;
}
`;
const CART_V2 = `export type Item = { price: number; qty: number };

/** Prices travel as integer cents. */
export function toCents(n: number): number {
  return Math.round(n * 100);
}

export function total(items: Item[]): number {
  let cents = 0;
  for (const it of items) cents += toCents(it.price) * it.qty;
  // Round only at the end, in cents.
  return Math.round(cents) / 100;
}
`;
const CART_TEST = `import { describe, it, expect } from 'vitest';
import { total } from '../src/cart';

describe('total', () => {
  it('adds in cents', () => {
    expect(total([{ price: 0.1, qty: 3 }])).toBe(0.3);
  });
});
`;

const isWriteStart = (e: AgentEvent) => e.kind === 'step.start' && e.step?.category === 'write' && !!e.step.target;

/** Simulated GET /sessions/:id/files for demo events: before/after of each write, plus files the engine skipped. */
export function demoFiles(events: AgentEvent[]): FileChange[] {
  const writes = events.filter(isWriteStart);
  const versions = [CART_V0, CART_V1, CART_V2];
  const out: FileChange[] = writes.map((e, i) => ({
    path: e.step!.target!, eventId: e.id, ts: e.ts, action: e.step!.action, agentId: e.agent.id,
    before: versions[Math.min(i, 2)] ?? null, after: versions[Math.min(i + 1, 2)] ?? null, created: false, deleted: false,
  }));
  const last = writes.at(-1);
  if (last && writes.length >= 2) {
    const at = { eventId: last.id, ts: last.ts, action: 'Write', agentId: last.agent.id, deleted: false };
    out.push({ ...at, path: 'test/cart.test.ts', before: null, after: CART_TEST, created: true });
    out.push({ ...at, path: '.env', before: null, after: null, created: false, skipped: 'secret' });
    out.push({ ...at, path: 'assets/receipt.png', before: null, after: null, created: false, skipped: 'binary' });
  }
  return out;
}

/** Simulated GET /sessions/:id/checkpoints: one before each write step. */
export function demoCheckpoints(events: AgentEvent[]): Checkpoint[] {
  const files = demoFiles(events);
  return events.filter(isWriteStart).map((e) => ({
    id: `cp-${e.id}`, eventId: e.id, ts: e.ts, label: `Before ${e.step!.action} ${e.step!.target}`, labelKey: 'checkpoint.before', labelParams: { action: e.step!.action, path: e.step!.target ?? '' },
    files: [...new Set(files.filter((f) => f.eventId === e.id).map((f) => f.path))],
  }));
}

const INTEGRATION_RULES: Record<string, RegExp> = {
  github: /^[\w.-]+\/[\w.-]+$/,
  slack: /^https:\/\/hooks\.slack\.com\//,
  otel: /^https?:\/\/\S+$/,
};

export type DemoOptions = { store?: AgentCityStore; speed?: number; loop?: boolean; autoDecideMs?: number };

/** Plays DEMO_SCRIPT into the store without an engine. Returns an EngineClient so the UI works unchanged. */
export function runDemo(opts: DemoOptions = {}): EngineClient {
  const store = opts.store ?? agentCityStore;
  const speed = opts.speed ?? 1;
  const autoMs = opts.autoDecideMs ?? 15_000;
  let i = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let waiting: { requestId: string; resolve: () => void } | undefined;
  let seq = 0;
  let paused = false;
  const emit = (e: Draft) => {
    const ev = { ...base, ...e, id: `demo-${Date.now()}-${seq++}`, ts: new Date().toISOString() } as AgentEvent;
    store.getState().dispatch({ type: 'event', event: ev });
    return ev;
  };
  const updateSession = (patch: { paused?: boolean }) => {
    const s = store.getState().sessions[SESSION];
    if (s) store.getState().dispatch({ type: 'session.update', session: { ...s, ...patch } });
  };
  const resolveGate = (requestId: string, decision: 'allow' | 'deny', by: string) => {
    if (!waiting || waiting.requestId !== requestId) return;
    const w = waiting;
    waiting = undefined;
    store.getState().dispatch({ type: 'approval.resolved', requestId, decision, by });
    emit({ agent: coder, kind: 'approval.result', approval: { requestId, decision, by } });
    if (decision === 'deny') {
      // The guarded step is blocked; skip its step.end.
      emit({ agent: coder, kind: 'step.end', step: { action: 'Bash', category: 'execute', status: 'blocked', summary: 'Denied by user' } });
      i++;
    }
    w.resolve();
  };
  const next = () => {
    if (stopped) return;
    if (paused) { timer = setTimeout(next, 200); return; }
    if (i >= DEMO_SCRIPT.length) {
      if (!opts.loop) return;
      i = 0;
      store.getState().dropSession(SESSION);
      store.getState().setConnection({ status: 'open', demo: true, url: 'demo' });
    }
    const s = DEMO_SCRIPT[i]!;
    timer = setTimeout(() => {
      i++;
      if (s.event) emit(s.event);
      if (s.gate) {
        const g = s.gate;
        const ev = emit({ agent: coder, kind: 'approval.request', approval: { requestId: g.requestId, reason: g.reason }, step: { action: 'Bash', category: 'execute', target: 'rm -rf node_modules && npm install' } });
        const approval: PendingApproval = { requestId: g.requestId, event: ev, createdAt: ev.ts, policyId: g.policyId };
        store.getState().dispatch({ type: 'approval.pending', approval });
        const auto = setTimeout(() => resolveGate(g.requestId, 'allow', 'demo-auto'), autoMs);
        waiting = { requestId: g.requestId, resolve: () => { clearTimeout(auto); next(); } };
        return;
      }
      next();
    }, s.delayMs / speed);
  };
  let lessons = demoLessons();
  let integrations: IntegrationStatus[] = defaultIntegrations();
  let forkSeq = 0;
  let lessonSeq = 0;
  const preloadPast = () => {
    store.getState().loadEvents(DEMO_PAST_SESSION, demoPastEvents());
    store.getState().mergeSessions([demoPastSummary()]);
  };
  store.getState().setConnection({ status: 'open', demo: true, url: 'demo', attempts: 0 });
  preloadPast();
  const client: EngineClient = {
    async listSessions() { return Object.values(store.getState().sessions); },
    async listLessons(q, project) {
      const needle = q?.trim().toLowerCase();
      return lessons.filter((l) => (!needle || `${l.text} ${l.evidence} ${l.tags.join(' ')}`.toLowerCase().includes(needle)) && (!project || !l.project || l.project === project));
    },
    async addLesson(input) {
      if (input.verified !== true) throw new Error('lesson must be verified (principle 5)');
      if (!input.evidence?.trim()) throw new Error('evidence required');
      const now = new Date().toISOString();
      const l: Lesson = { id: `demo-l${++lessonSeq}`, text: input.text, ...(input.project ? { project: input.project } : {}), tags: input.tags ?? [],
        source: input.source, evidence: input.evidence, verified: true, score: 1, uses: 0, createdAt: now, updatedAt: now };
      lessons = [l, ...lessons];
      return l;
    },
    async lessonFeedback(id, helped) {
      const l = lessons.find((x) => x.id === id);
      if (!l) throw new Error('lesson not found');
      const next = { ...l, uses: l.uses + 1, score: Math.max(0, l.score + (helped ? 1 : -1)), updatedAt: new Date().toISOString() };
      lessons = lessons.map((x) => (x.id === id ? next : x));
      return next;
    },
    // Demo: simulates PATCH/DELETE /lessons/:id locally (same rules as the engine: evidence and verified never change).
    async updateLesson(id, patch) {
      const l = lessons.find((x) => x.id === id);
      if (!l) throw new EngineError('lesson not found', 404);
      if (patch.text !== undefined && !patch.text.trim()) throw new EngineError('text must be a non-empty string', 400);
      const next: Lesson = { ...l, updatedAt: new Date().toISOString() };
      if (patch.text !== undefined) next.text = patch.text.trim();
      if (patch.tags !== undefined) next.tags = patch.tags;
      if (patch.project !== undefined) { if (patch.project) next.project = patch.project; else delete next.project; }
      lessons = lessons.map((x) => (x.id === id ? next : x));
      return next;
    },
    async deleteLesson(id) {
      if (!lessons.some((x) => x.id === id)) throw new EngineError('lesson not found', 404);
      lessons = lessons.filter((x) => x.id !== id);
    },
    async listFiles(sid) { return demoFiles(store.getState().events[sid] ?? []); },
    async listCheckpoints(sid) { return demoCheckpoints(store.getState().events[sid] ?? []); },
    async rewind(sid, req) {
      const s = store.getState().sessions[sid];
      if (!s?.paused && !s?.endedAt) throw new EngineError('session must be paused', 409);
      const evs = store.getState().events[sid] ?? [];
      const cps = demoCheckpoints(evs);
      const cp = cps.find((c) => c.id === req.checkpointId);
      if (!cp) throw new EngineError('checkpoint not found', 404);
      const files = demoFiles(evs);
      const affected = filesAffectedByRewind(cp, cps, files);
      const created = new Set(files.filter((f) => f.created && f.ts >= cp.ts).map((f) => f.path));
      const skipped = new Set(files.filter((f) => f.skipped).map((f) => f.path));
      return {
        restored: affected.filter((f) => !created.has(f) && !skipped.has(f)),
        deleted: affected.filter((f) => created.has(f)),
        skipped: affected.filter((f) => skipped.has(f)),
      };
    },
    async fork(sid, req) {
      if (sid === DEMO_PAST_SESSION) throw new EngineError('not a git repository', 409);
      const n = ++forkSeq;
      const name = req.name?.trim() || `agentcity/fork-${n}`;
      return { branch: name, worktree: `~/code/shop-api.worktrees/${name.replace(/[^\w.-]+/g, '-')}` };
    },
    async listIntegrations() { return integrations; },
    async putIntegration(id, cfg) {
      const target = cfg.target?.trim() || undefined;
      if (target && !INTEGRATION_RULES[id]?.test(target)) throw new EngineError(`invalid target for ${id}`, 400);
      if (cfg.enabled && !target) throw new EngineError(`${id} needs a target before it can be enabled`, 400);
      const next: IntegrationStatus = { id, enabled: cfg.enabled, configured: !!target, ...(target ? { target } : {}) };
      integrations = integrations.map((i) => (i.id === id ? next : i));
      return next;
    },
    async exportOtel(sid, endpoint) {
      const otel = integrations.find((i) => i.id === 'otel');
      if (!endpoint && !otel?.enabled) throw new EngineError('OpenTelemetry export is off', 400);
      return { spans: (store.getState().events[sid] ?? []).filter((e) => e.kind === 'step.start').length };
    },
    async shareGithub(_sid, req) {
      const gh = integrations.find((i) => i.id === 'github');
      if (!gh?.enabled || !gh.target) throw new EngineError('GitHub integration is off', 400);
      return { ok: true, url: `https://github.com/${gh.target}/pull/${req.pr}` };
    },
    url: 'demo',
    async decideApproval(requestId, d) { resolveGate(requestId, d.decision, d.by ?? 'ui'); },
    async sendControl(_sid, cmd) {
      if (cmd.type === 'pause') { paused = true; updateSession({ paused: true }); }
      else if (cmd.type === 'resume') { paused = false; updateSession({ paused: false }); }
      else if (cmd.type === 'prune') {
        const nodes = store.getState().events[SESSION]?.filter((e) => e.kind === 'plan.update').at(-1)?.plan?.nodes ?? [];
        const pruned = new Set([cmd.nodeId]);
        for (let changed = true; changed;) {
          changed = false;
          for (const n of nodes) if (n.parentId && pruned.has(n.parentId) && !pruned.has(n.id)) { pruned.add(n.id); changed = true; }
        }
        emit({ agent: director, kind: 'plan.update', plan: { nodes: nodes.map((n) => (pruned.has(n.id) ? { ...n, state: 'pruned' as const } : n)) } });
      }
    },
    async loadSession() { /* all in memory */ },
    close() { stopped = true; if (timer) clearTimeout(timer); store.getState().setConnection({ status: 'closed' }); },
  };
  setCurrentClient(client);
  next();
  return client;
}
