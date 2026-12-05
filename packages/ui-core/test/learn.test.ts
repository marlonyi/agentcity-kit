import { describe, it, expect, vi } from 'vitest';
import type { AgentEvent, Lesson } from '@agent-city/spec';
import {
  createAgentCityStore, createReplayPlayer, demoEvents, demoLessons, demoPastEvents, lessonDraftProblems, memoryMetrics,
  openReplay, playbackDelay, refreshLessons, runDemo, sendLessonFeedback, sessionCardMarkdown, submitLesson, summarizeSession,
  DEMO_PAST_SESSION, MAX_GAP_MS, type EngineClient,
} from '../src/index.js';

let n = 0;
const ev = (sid: string, ms: number, kind: string, extra: Partial<AgentEvent> = {}): AgentEvent => ({
  v: '0.1', id: `x${n++}`, ts: new Date(Date.UTC(2026, 0, 1) + ms).toISOString(), source: { tool: 't' },
  session: { id: sid }, agent: { id: 'a' }, kind, ...extra,
} as AgentEvent);
const stepPair = (sid: string, ms: number, target: string, status: 'ok' | 'error', category = 'test') => [
  ev(sid, ms, 'step.start', { step: { action: 'Bash', category: category as 'test', target } }),
  ev(sid, ms + 1, 'step.end', { step: { action: 'Bash', category: category as 'test', status } }),
];
const lesson = (id: string, score: number, uses = 0): Lesson => ({
  id, text: id, tags: [], source: { tool: 't' }, evidence: 'ok', verified: true, score, uses, createdAt: '', updatedAt: '',
});

describe('memoryMetrics', () => {
  it('counts lessons, average score and repeated errors avoided', () => {
    const past = [...stepPair('s1', 0, 'pnpm test', 'error'), ...stepPair('s1', 10, 'lint', 'error')];
    const now = [
      ev('s2', 100, 'lesson.recall', { lesson: { id: 'l1', text: 'x' } }),
      ...stepPair('s2', 110, 'pnpm test', 'ok'),
      ...stepPair('s2', 120, 'pnpm test', 'ok'), // same pair counted once
      ...stepPair('s2', 130, 'other', 'ok'), // never failed before
    ];
    const noRecall = stepPair('s3', 200, 'lint', 'ok'); // no recall in session -> not counted
    const m = memoryMetrics([lesson('a', 2, 3), lesson('b', 4, 1)], { s1: past, s2: now, s3: noRecall });
    expect(m).toEqual({ lessonCount: 2, avgScore: 3, totalUses: 4, repeatedErrorsAvoided: 1 });
    expect(memoryMetrics([], {}).avgScore).toBe(0);
  });
  it('demo data shows avoided errors', () => {
    const live = demoEvents();
    expect(memoryMetrics(demoLessons(), { [DEMO_PAST_SESSION]: demoPastEvents(), 'demo-session': live }).repeatedErrorsAvoided).toBeGreaterThan(0);
  });
});

describe('lesson form rules', () => {
  it('requires text, evidence and verified', () => {
    expect(lessonDraftProblems({ text: '', evidence: ' ', verified: false })).toEqual(['text', 'evidence', 'verified']);
    expect(lessonDraftProblems({ text: 'a', evidence: 'pnpm test ok', verified: true })).toEqual([]);
  });
  it('submit/feedback/refresh go through the client and update the store', async () => {
    const store = createAgentCityStore();
    const l = lesson('n1', 1);
    const client = {
      url: 't', close: vi.fn(), loadSession: vi.fn(), decideApproval: vi.fn(), sendControl: vi.fn(),
      addLesson: vi.fn(async () => l), lessonFeedback: vi.fn(async () => ({ ...l, score: 2, uses: 1 })),
      listLessons: vi.fn(async () => [l]),
    } as unknown as EngineClient;
    await expect(submitLesson({ text: 'a', evidence: '', verified: true }, { store, client })).rejects.toThrow(/evidence/);
    await submitLesson({ text: ' a ', evidence: 'e', verified: true, tags: 'x, y' }, { store, client });
    expect(client.addLesson).toHaveBeenCalledWith({ text: 'a', evidence: 'e', verified: true, source: { tool: 'agentcity-ui' }, tags: ['x', 'y'] });
    await sendLessonFeedback('n1', true, { store, client });
    expect(store.getState().lessons[0]).toMatchObject({ score: 2, uses: 1 });
    await refreshLessons('q', undefined, { store, client });
    expect(client.listLessons).toHaveBeenCalledWith('q', undefined);
    expect(store.getState().lessonsStatus).toBe('ready');
  });
});

describe('summarizeSession', () => {
  it('summarizes demo: steps, errors, approvals, lessons, files without secrets', () => {
    const evs = [
      ...demoEvents(),
      ev('demo-session', 0, 'step.start', { step: { action: 'Read', category: 'read', target: '.env' } }),
      ev('demo-session', 0, 'step.start', { step: { action: 'Mystery', category: 'quantum' as 'other', target: 'x' } }),
    ];
    const c = summarizeSession(evs);
    expect(c.sessionId).toBe('demo-session');
    expect(c.errors).toBe(1);
    expect(c.steps.test).toBe(2);
    expect(c.steps.other).toBeGreaterThanOrEqual(2);
    expect(c.approvals).toEqual({ allow: 1, deny: 0 });
    expect(c.lessonsRecalled.map((l) => l.id)).toEqual(['l1']);
    expect(c.lessonsWritten.map((l) => l.id)).toEqual(['l2']);
    expect(c.files).toEqual(['src/cart.ts']);
    expect(c.costUsd).toBeUndefined();
    expect(c.durationMs).toBeGreaterThan(0);
    const md = sessionCardMarkdown(c, 'en');
    expect(md).toContain('Built with AgentCity: 1 lessons applied, 1 human approvals');
    expect(sessionCardMarkdown(c, 'es')).toContain('Construido con AgentCity: 1 lecciones aplicadas, 1 aprobaciones humanas');
    expect(md).not.toContain('.env');
  });
  it('sums cost and tolerates empty input', () => {
    expect(summarizeSession(demoPastEvents()).costUsd).toBeGreaterThan(0);
    const e = summarizeSession([]);
    expect(e.totalSteps).toBe(0);
    expect(e.durationMs).toBe(0);
  });
});

describe('replay player', () => {
  it('compresses gaps and scales by speed', () => {
    const evs = [ev('s', 0, 'metric'), ev('s', 1000, 'metric'), ev('s', 100_000, 'metric')];
    expect(playbackDelay(evs, 0, 1)).toBe(1000);
    expect(playbackDelay(evs, 0, 4)).toBe(250);
    expect(playbackDelay(evs, 1, 2)).toBe(MAX_GAP_MS / 2);
  });
  it('plays, pauses, changes speed, scrubs and stops at the end', () => {
    const store = createAgentCityStore();
    store.getState().loadEvents('s', [ev('s', 0, 'session.start'), ev('s', 100, 'metric'), ev('s', 200, 'metric'), ev('s', 300, 'session.end')]);
    store.getState().selectSession('s');
    const timers: { fn: () => void; ms: number }[] = [];
    const p = createReplayPlayer({ store, setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: () => {} });
    p.play();
    expect(store.getState().cursor).toBe(0);
    expect(store.getState().playback.playing).toBe(true);
    timers.at(-1)!.fn();
    expect(store.getState().cursor).toBe(1);
    p.setSpeed(2);
    expect(timers.at(-1)!.ms).toBe(50);
    p.pause();
    timers.at(-1)!.fn(); // stale timer does nothing
    expect(store.getState().cursor).toBe(1);
    p.seek(2);
    expect(store.getState().cursor).toBe(2);
    p.play();
    timers.at(-1)!.fn();
    expect(store.getState().cursor).toBe(3);
    expect(store.getState().playback.playing).toBe(false);
    p.dispose();
  });
});

describe('demo client', () => {
  it('serves lessons, past sessions and rejects unverified lessons', async () => {
    const store = createAgentCityStore();
    const c = runDemo({ store, speed: 1000 });
    expect(store.getState().events[DEMO_PAST_SESSION]?.length).toBeGreaterThan(5);
    expect((await c.listSessions!()).some((s) => s.id === DEMO_PAST_SESSION)).toBe(true);
    expect((await c.listLessons!('cents')).map((l) => l.id)).toEqual(['l1']);
    await expect(c.addLesson!({ text: 'x', evidence: 'y', verified: false, source: { tool: 't' } })).rejects.toThrow();
    await openReplay(DEMO_PAST_SESSION, { store, client: c });
    expect(store.getState().selectedSessionId).toBe(DEMO_PAST_SESSION);
    expect(store.getState().cursor).toBe(0);
    c.close();
  });
});

describe('session card privacy', () => {
  const homes = [
    ['windows', 'C:\\Users\\alice\\code\\shop', 'c:\\users\\alice\\code\\shop\\src\\a.ts', 'C:\\Users\\alice\\other\\b.ts', '~/other/b.ts'],
    ['linux', '/home/alice/code/shop', '/home/alice/code/shop/src/a.ts', '/home/alice/other/b.ts', '~/other/b.ts'],
    ['macos', '/Users/alice/code/shop', '/Users/alice/code/shop/src/a.ts', '/Users/alice/other/b.ts', '~/other/b.ts'],
  ] as const;
  for (const [os, cwd, inside, outside, expected] of homes) {
    it(`strips absolute home paths (${os})`, () => {
      const sid = `p-${os}`;
      const evs = [
        ev(sid, 0, 'session.start', { session: { id: sid, cwd, project: 'shop sk-ant-api03-abcdefghijklmnop' } }),
        ...stepPair(sid, 10, inside, 'ok', 'write'),
        ...stepPair(sid, 20, outside, 'ok', 'read'),
      ];
      const c = summarizeSession(evs);
      expect(c.files).toEqual(['src/a.ts', expected].sort());
      const md = sessionCardMarkdown(c, 'en');
      expect(JSON.stringify(c)).not.toMatch(/alice|sk-ant-api03/);
      expect(md).not.toMatch(/alice|sk-ant-api03/);
    });
  }
  it('redacts secrets in sessionId and agents', () => {
    const c = summarizeSession([], { id: 'API_KEY=hunter2', agents: ['token sk-ant-api03-abcdefghijklmnop'] } as never);
    expect(JSON.stringify(c)).not.toMatch(/hunter2|abcdefghijklmnop/);
  });
});
