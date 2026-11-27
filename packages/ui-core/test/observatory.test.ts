import { describe, it, expect, vi } from 'vitest';
import {
  EngineError, connectEngine, createAgentCityStore, demoCheckpoints, demoEvents, demoFiles, deriveTimeline, diffHunks, diffLines, diffStats,
  filesAffectedByRewind, filterTimeline, forkSession, groupTimeline, mainAgentId, deriveAgents, narrate, refreshFiles, refreshIntegrations,
  rewindSession, runDemo, saveIntegration, selectAllCityAgents, shareSessionGithub, exportSessionOtel, toCityAgent, toSplitRows,
  mapStationFor, type WebSocketLike,
} from '../src/index.js';

const apply = (a: string, lines: ReturnType<typeof diffLines>) => lines.filter((l) => l.op !== 'add').map((l) => l.text).join('\n') === a;

describe('diffLines', () => {
  it('finds the minimal line edits and numbers both sides', () => {
    const a = 'a\nb\nc\nd\n';
    const b = 'a\nB\nc\nd\ne\n';
    const d = diffLines(a, b);
    expect(d.map((l) => `${l.op[0]}${l.text}`)).toEqual(['sa', 'db', 'aB', 'sc', 'sd', 'ae']);
    expect(diffStats(d)).toEqual({ added: 2, removed: 1 });
    expect(d.find((l) => l.text === 'e')).toMatchObject({ b: 5 });
    expect(d.find((l) => l.text === 'b')).toMatchObject({ a: 2 });
    expect(apply('a\nb\nc\nd', d)).toBe(true);
  });

  it('handles created, deleted, empty and CRLF content', () => {
    expect(diffLines(null, 'x\ny').every((l) => l.op === 'add')).toBe(true);
    expect(diffLines('x\r\ny\r\n', null).every((l) => l.op === 'del')).toBe(true);
    expect(diffLines('x\r\n', 'x\n')).toEqual([{ op: 'same', text: 'x', a: 1, b: 1 }]);
    expect(diffLines('', '')).toEqual([]);
  });

  it('is correct on random edits (old side reconstructs, new side reconstructs)', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    for (let k = 0; k < 40; k++) {
      const a = Array.from({ length: 30 }, () => String(Math.floor(rnd() * 6)));
      const b = a.filter(() => rnd() > 0.3).flatMap((x) => (rnd() > 0.8 ? [x, 'n'] : [x]));
      const d = diffLines(a.join('\n'), b.join('\n'));
      expect(d.filter((l) => l.op !== 'add').map((l) => l.text)).toEqual(a);
      expect(d.filter((l) => l.op !== 'del').map((l) => l.text)).toEqual(b);
    }
  });

  it('collapses unchanged runs and pairs rows side by side', () => {
    const a = Array.from({ length: 20 }, (_, i) => `l${i}`).join('\n');
    const b = a.replace('l10', 'L10');
    const chunks = diffHunks(diffLines(a, b), 2);
    expect(chunks.map((c) => c.kind)).toEqual(['gap', 'lines', 'gap']);
    expect(chunks[0]).toEqual({ kind: 'gap', count: 8 });
    const rows = toSplitRows(diffLines('x\ny', 'x\nY\nZ'));
    expect(rows).toHaveLength(3);
    expect(rows[1]).toMatchObject({ left: { op: 'del', text: 'y' }, right: { op: 'add', text: 'Y' } });
    expect(rows[2]!.left).toBeUndefined();
  });
});

describe('narrative timeline', () => {
  const tl = deriveTimeline(demoEvents());
  it('groups consecutive entries by agent (turns) with the worst status', () => {
    const groups = groupTimeline(tl);
    expect(groups.length).toBeGreaterThan(3);
    for (let i = 1; i < groups.length; i++) expect(groups[i]!.agentId).not.toBe(groups[i - 1]!.agentId);
    expect(groups.reduce((n, g) => n + g.entries.length, 0)).toBe(tl.length);
    expect(groups.some((g) => g.agentId === 'tester-1' && g.status === 'error')).toBe(true);
  });
  it('narrates in es and en, including unknown categories', () => {
    const edit = tl.find((e) => e.action === 'Edit')!;
    expect(narrate(edit, 'es').sentence).toBe('coder-1 editó src/cart.ts');
    expect(narrate(edit, 'en').sentence).toBe('coder-1 edited src/cart.ts');
    const odd = tl.find((e) => e.action === 'Teleport')!;
    expect(narrate(odd, 'en').verb).toBe('used Teleport');
    expect(narrate({ ...odd, kind: 'future.kind' }, 'es').verb).toContain('hizo algo nuevo');
  });
  it('filters by category, agent and status', () => {
    expect(filterTimeline(tl, { category: 'test' }).every((e) => e.category === 'test')).toBe(true);
    expect(filterTimeline(tl, { agentId: 'tester-1', status: 'error' })).toHaveLength(1);
    expect(filterTimeline(tl, { category: 'all', agentId: 'all', status: 'all' })).toHaveLength(tl.length);
  });
});

describe('city helpers', () => {
  it('maps agents to city inputs with action, lastStatus and startedAt', () => {
    const evs = demoEvents();
    const idx = evs.findIndex((e) => e.kind === 'step.start' && e.step?.action === 'Edit');
    const agents = deriveAgents(evs.slice(0, idx + 1));
    const coder = toCityAgent(agents.find((a) => a.id === 'coder-1')!, 's', 'claude-code');
    expect(coder).toMatchObject({ status: 'working', category: 'write', action: 'Edit', lastStatus: 'ok', startedAt: evs[idx]!.ts });
    expect(mainAgentId(agents)).toBe('director');
    expect(mapStationFor({ kind: 'step', category: 'quantum' })).toBe('other');
    expect(mapStationFor({ kind: 'idle' })).toBe('plaza');
  });
  it('city mode lists every session and keeps ids unique', () => {
    const store = createAgentCityStore();
    for (const e of demoEvents()) store.getState().dispatch({ type: 'event', event: e });
    for (const e of demoEvents()) store.getState().dispatch({ type: 'event', event: { ...e, id: `b-${e.id}`, session: { id: 'other' } } });
    const all = selectAllCityAgents(store.getState());
    expect(new Set(all.map((a) => a.id)).size).toBe(all.length);
    expect(all.length).toBe(6);
    expect(selectAllCityAgents(store.getState())).toBe(all);
  });
});

function fakeFetch(routes: Record<string, { status?: number; body: unknown }>) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url.replace('http://x', '')}`;
    const r = routes[key] ?? { status: 404, body: { error: 'not found' } };
    return { ok: (r.status ?? 200) < 400, status: r.status ?? 200, json: async () => r.body } as Response;
  });
}
const noWs = () => ({ readyState: 0, send() {}, close() {}, onopen: null, onclose: null, onerror: null, onmessage: null }) as WebSocketLike;

describe('engine client (protocol 0.2)', () => {
  it('calls the observatory, time-travel and integration endpoints', async () => {
    const store = createAgentCityStore();
    const fetch = fakeFetch({
      'GET /sessions/s1/files': { body: [{ path: 'a.ts', eventId: 'e1', ts: 't', action: 'Edit', agentId: 'x', before: 'a', after: 'b', created: false, deleted: false },
        { path: 'k.ts', eventId: 'e1', ts: 't', action: 'Edit', agentId: 'x', before: 'k', after: 'API_KEY=sk-ant-api03-abcdefghijklmnopqrstu', created: false, deleted: false }] },
      'POST /sessions/s1/rewind': { status: 409, body: { error: 'session must be paused' } },
      'POST /sessions/s1/fork': { body: { branch: 'b', worktree: '/w' } },
      'GET /integrations': { body: [{ id: 'slack', enabled: true, configured: true, target: 'https://hooks.slack.com/x' }] },
      'PUT /integrations/github': { body: { id: 'github', enabled: true, configured: true, target: 'o/r' } },
      'POST /sessions/s1/export/otel': { body: { spans: 3 } },
    });
    const client = connectEngine('http://x', { store, fetch: fetch as never, WebSocket: noWs, setTimeout: () => 0, clearTimeout: () => {} });
    await refreshFiles('s1', { store, client });
    expect(store.getState().files.s1).toHaveLength(2);
    expect(store.getState().files.s1![1]).toMatchObject({ skipped: 'secret', after: null });
    const rw = await rewindSession('s1', 'cp1', { store, client });
    expect(rw).toMatchObject({ ok: false, status: 409, error: 'session must be paused' });
    expect(fetch).toHaveBeenCalledWith('http://x/sessions/s1/rewind', expect.objectContaining({ method: 'POST', body: JSON.stringify({ checkpointId: 'cp1' }) }));
    expect(await forkSession('s1', 'cp1', 'try', { store, client })).toEqual({ ok: true, value: { branch: 'b', worktree: '/w' } });
    await refreshIntegrations({ store, client });
    expect(store.getState().integrations.map((i) => `${i.id}:${i.enabled}`)).toEqual(['github:false', 'slack:true', 'otel:false']);
    expect((await saveIntegration('github', { enabled: true, target: 'o/r' }, { store, client })).ok).toBe(true);
    expect(store.getState().integrations.find((i) => i.id === 'github')?.enabled).toBe(true);
    expect(await exportSessionOtel('s1', undefined, { store, client })).toEqual({ ok: true, value: { spans: 3 } });
    const share = await shareSessionGithub('s1', 12, { store, client });
    expect(share).toMatchObject({ ok: false, status: 404, unavailable: true });
    expect(fetch).toHaveBeenCalledWith('http://x/sessions/s1/share/github', expect.objectContaining({ body: JSON.stringify({ pr: 12 }) }));
    expect((await shareSessionGithub('s1', -1, { store, client })).ok).toBe(false);
    client.close();
  });

  it('EngineError keeps the HTTP status', () => {
    expect(new EngineError('x', 409).status).toBe(409);
  });
});

describe('demo simulation', () => {
  it('derives files (with skipped ones) and a checkpoint per write', () => {
    const evs = demoEvents();
    const files = demoFiles(evs);
    expect(files.filter((f) => f.path === 'src/cart.ts')).toHaveLength(2);
    expect(files.find((f) => f.path === '.env')?.skipped).toBe('secret');
    expect(files.find((f) => f.path === 'test/cart.test.ts')?.created).toBe(true);
    const cps = demoCheckpoints(evs);
    expect(cps).toHaveLength(2);
    expect(filesAffectedByRewind(cps[0]!, cps, files)).toEqual(['.env', 'assets/receipt.png', 'src/cart.ts', 'test/cart.test.ts']);
  });

  it('rewind requires pause, fork fails on non-git, integrations validate targets', async () => {
    vi.useFakeTimers();
    const store = createAgentCityStore();
    const client = runDemo({ store, speed: 100 });
    await vi.advanceTimersByTimeAsync(60_000);
    const sid = 'demo-session';
    const cps = await client.listCheckpoints!(sid);
    expect(cps.length).toBe(2);
    await client.sendControl(sid, { type: 'resume' });
    // finished sessions can be rewound; a live, running one cannot
    store.getState().dispatch({ type: 'session.update', session: { ...store.getState().sessions[sid]!, endedAt: undefined, paused: false } });
    expect((await rewindSession(sid, cps[0]!.id, { store, client })).ok).toBe(false);
    await client.sendControl(sid, { type: 'pause' });
    const ok = await rewindSession(sid, cps[0]!.id, { store, client });
    expect(ok).toMatchObject({ ok: true, value: { restored: ['src/cart.ts'], deleted: ['test/cart.test.ts'] } });
    expect((await forkSession(sid, cps[1]!.id, undefined, { store, client })).ok).toBe(true);
    expect(await forkSession('demo-yesterday', 'cp-x', undefined, { store, client })).toMatchObject({ ok: false, status: 409 });
    expect((await saveIntegration('slack', { enabled: true, target: 'http://evil' }, { store, client })).ok).toBe(false);
    expect((await shareSessionGithub(sid, 3, { store, client })).ok).toBe(false);
    await saveIntegration('github', { enabled: true, target: 'acme/shop' }, { store, client });
    expect(await shareSessionGithub(sid, 3, { store, client })).toMatchObject({ ok: true, value: { url: 'https://github.com/acme/shop/pull/3' } });
    client.close();
    vi.useRealTimers();
  });
});
