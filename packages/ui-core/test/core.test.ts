import { describe, it, expect, vi } from 'vitest';
import type { AgentEvent, ServerMessage } from '@agent-city/spec';
import {
  reduce, initialState, MAX_EVENTS_PER_SESSION, createAgentCityStore, connectEngine, backoffDelay,
  selectAgents, selectPlan, selectTimeline, selectReplay, selectVisibleEvents, t, demoEvents, decideApproval,
  type WebSocketLike,
} from '../src/index.js';

let n = 0;
const ev = (kind: string, extra: Partial<AgentEvent> = {}, agent = 'a1', sid = 's1'): AgentEvent => ({
  v: '0.1', id: `e${n++}`, ts: new Date(Date.UTC(2026, 0, 1, 0, 0, 0, n)).toISOString(),
  source: { tool: 'claude-code' }, session: { id: sid }, agent: { id: agent, role: 'coder' }, kind, ...extra,
} as AgentEvent);

const apply = (msgs: ServerMessage[]) => msgs.reduce(reduce, initialState());

describe('reduce', () => {
  it('adds events, derives session and selects it', () => {
    const s = apply([{ type: 'event', event: ev('session.start') }]);
    expect(s.events.s1).toHaveLength(1);
    expect(s.sessions.s1?.eventCount).toBe(1);
    expect(s.selectedSessionId).toBe('s1');
  });
  it('dedupes by id and caps events per session', () => {
    const e = ev('metric');
    let s = apply([{ type: 'event', event: e }, { type: 'event', event: e }]);
    expect(s.events.s1).toHaveLength(1);
    for (let i = 0; i < MAX_EVENTS_PER_SESSION + 10; i++) s = reduce(s, { type: 'event', event: ev('metric') });
    expect(s.events.s1).toHaveLength(MAX_EVENTS_PER_SESSION);
  });
  it('tracks approvals', () => {
    const req = ev('approval.request', { approval: { requestId: 'r1' } });
    let s = apply([{ type: 'approval.pending', approval: { requestId: 'r1', event: req, createdAt: req.ts } }]);
    expect(Object.keys(s.approvals)).toEqual(['r1']);
    s = reduce(s, { type: 'approval.resolved', requestId: 'r1', decision: 'allow' });
    expect(s.approvals).toEqual({});
  });
  it('ignores unknown message types and unknown kinds/categories', () => {
    const s0 = initialState();
    expect(reduce(s0, { type: 'nope' } as unknown as ServerMessage)).toBe(s0);
    const s = apply([
      { type: 'event', event: ev('future.kind') },
      { type: 'event', event: ev('step.start', { step: { action: 'Warp', category: 'teleport' as never } }) },
    ]);
    const a = selectAgents(s)[0]!;
    expect(a.activity).toMatchObject({ kind: 'step', category: 'other' });
  });
  it('handles hello with authoritative summaries', () => {
    const e = ev('session.start');
    const s = apply([{ type: 'hello', health: { ok: true, name: 'agentcity-engine', version: '0', specVersion: '0.1', protocolVersion: '0.2' },
      sessions: [{ id: 's1', tool: 'x', startedAt: e.ts, lastEventAt: e.ts, eventCount: 99, agents: ['a1'] }], approvals: [], recent: [e] }]);
    expect(s.sessions.s1?.eventCount).toBe(99);
    expect(s.events.s1).toHaveLength(1);
  });
});

describe('derived state', () => {
  it('agent states, plan, timeline and replay cursor', () => {
    const store = createAgentCityStore();
    const d = store.getState().dispatch;
    d({ type: 'event', event: ev('plan.update', { plan: { nodes: [{ id: 'g', label: 'Goal', state: 'active' }] } }) });
    d({ type: 'event', event: ev('step.start', { step: { action: 'Read', category: 'read', target: 'a.ts' } }) });
    d({ type: 'event', event: ev('step.end', { step: { action: 'Read', category: 'read', status: 'ok', durationMs: 5 } }) });
    d({ type: 'event', event: ev('approval.request', { approval: { requestId: 'r' } }) });
    let s = store.getState();
    expect(selectAgents(s)[0]!.activity.kind).toBe('waiting');
    expect(selectPlan(s)).toHaveLength(1);
    const tl = selectTimeline(s);
    expect(tl[1]).toMatchObject({ action: 'Read', status: 'ok', durationMs: 5 });
    expect(selectAgents(s)).toBe(selectAgents(s)); // memoized
    store.getState().setCursor(1);
    s = store.getState();
    expect(selectVisibleEvents(s)).toHaveLength(2);
    expect(selectAgents(s)[0]!.activity).toMatchObject({ kind: 'step', category: 'read' });
    expect(selectReplay(s)).toMatchObject({ live: false, index: 1, max: 3 });
    d({ type: 'event', event: ev('approval.result', { approval: { requestId: 'r', decision: 'deny' } }) });
    store.getState().setCursor(null);
    expect(selectAgents(store.getState())[0]!.activity.kind).toBe('blocked');
  });
  it('demo fixture is consistent', () => {
    const s = demoEvents().reduce((st, e) => reduce(st, { type: 'event', event: e }), initialState());
    expect(selectAgents(s).length).toBe(3);
    expect(selectAgents(s).every((a) => a.activity.kind === 'done')).toBe(true);
  });
});

describe('i18n', () => {
  it('translates with vars and falls back', () => {
    expect(t('control.pause', 'en')).toBe('Pause');
    expect(t('control.pause', 'es')).toBe('Pausar');
    expect(t('sessions.events', 'en', { n: 3 })).toBe('3 events');
    expect(t('missing.key', 'en')).toBe('missing.key');
  });
});

class FakeWs implements WebSocketLike {
  static all: FakeWs[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: ((ev: unknown) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  constructor(public url: string) { FakeWs.all.push(this); }
  send(d: string) { this.sent.push(d); }
  close() { this.readyState = 3; this.onclose?.({}); }
  open() { this.readyState = 1; this.onopen?.({}); }
  fail() { this.readyState = 3; this.onclose?.({}); }
  push(m: unknown) { this.onmessage?.({ data: typeof m === 'string' ? m : JSON.stringify(m) }); }
}

describe('connectEngine', () => {
  it('connects, dispatches, reconnects with backoff, sends decisions', async () => {
    vi.useFakeTimers();
    FakeWs.all = [];
    const store = createAgentCityStore();
    const fetchMock = vi.fn(async () => new Response('{}'));
    const c = connectEngine('http://127.0.0.1:4317', { store, WebSocket: (u) => new FakeWs(u), fetch: fetchMock as never, baseDelayMs: 100, maxDelayMs: 1000 });
    expect(FakeWs.all[0]!.url).toBe('ws://127.0.0.1:4317/ws');
    expect(store.getState().connection.status).toBe('connecting');
    FakeWs.all[0]!.open();
    expect(store.getState().connection.status).toBe('open');
    FakeWs.all[0]!.push({ type: 'event', event: ev('session.start') });
    FakeWs.all[0]!.push('not json');
    expect(store.getState().events.s1).toHaveLength(1);

    await decideApproval('r1', 'allow');
    expect(JSON.parse(FakeWs.all[0]!.sent[0]!)).toEqual({ type: 'approval.decide', requestId: 'r1', decision: { decision: 'allow', by: 'ui' } });

    FakeWs.all[0]!.fail();
    expect(store.getState().connection).toMatchObject({ status: 'closed', attempts: 1, retryInMs: 100 });
    vi.advanceTimersByTime(100);
    expect(FakeWs.all).toHaveLength(2);
    FakeWs.all[1]!.fail();
    expect(store.getState().connection.retryInMs).toBe(200);
    // While closed, falls back to HTTP.
    await c.sendControl('s1', { type: 'pause' });
    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:4317/sessions/s1/control', expect.objectContaining({ method: 'POST' }));
    vi.advanceTimersByTime(200);
    FakeWs.all[2]!.open();
    expect(store.getState().connection.attempts).toBe(0);
    c.close();
    vi.advanceTimersByTime(10_000);
    expect(FakeWs.all).toHaveLength(3);
    vi.useRealTimers();
  });
  it('backoff is capped', () => {
    expect(backoffDelay(0)).toBe(500);
    expect(backoffDelay(20)).toBe(15_000);
  });
});
