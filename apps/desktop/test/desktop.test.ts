import { describe, expect, it } from 'vitest';
import {
  approvalGateUrl,
  computeTrayState,
  DEFAULT_SHORTCUT,
  detectLang,
  EngineClient,
  engineBase,
  isLoopbackUrl,
  isValidShortcut,
  newApprovals,
  parseApprovals,
  parseDesktopConfig,
  resolvePort,
  type FetchLike,
} from '../src/index.js';

const approval = (id: string) => ({ requestId: id, createdAt: '2026-01-01T00:00:00Z', event: { step: { action: 'Bash', target: 'rm -rf dist' }, source: { tool: 'claude-code' } } });

describe('parseApprovals', () => {
  it('extracts the fields and drops invalid entries', () => {
    const out = parseApprovals([approval('a'), null, { requestId: '' }, { foo: 1 }, { requestId: 'b' }]);
    expect(out).toEqual([
      { requestId: 'a', action: 'Bash', target: 'rm -rf dist', tool: 'claude-code', createdAt: '2026-01-01T00:00:00Z' },
      { requestId: 'b', action: 'tool', createdAt: new Date(0).toISOString() },
    ]);
  });
  it('returns [] for non-arrays', () => {
    expect(parseApprovals({ error: 'x' })).toEqual([]);
    expect(parseApprovals(undefined)).toEqual([]);
  });
  it('detects new approvals only once', () => {
    const cur = parseApprovals([approval('a'), approval('b')]);
    expect(newApprovals(new Set(['a']), cur).map((a) => a.requestId)).toEqual(['b']);
  });
  it('builds the gate url without deciding anything', () => {
    expect(approvalGateUrl('http://127.0.0.1:4317', 'r 1')).toBe('http://127.0.0.1:4317/?view=control&approval=r+1');
    expect(approvalGateUrl('http://127.0.0.1:4317')).toBe('http://127.0.0.1:4317/?view=control');
  });
});

describe('computeTrayState', () => {
  it('is amber with pending approvals', () => {
    const s = computeTrayState({ online: true, pending: 2, activeSessions: 1, lang: 'es' });
    expect(s.icon).toBe('amber');
    expect(s.items.approvals).toBe('Aprobaciones pendientes (2)');
    expect(s.approvalsEnabled).toBe(true);
    expect(s.pauseEnabled).toBe(true);
  });
  it('is normal without approvals and offline when the engine is down', () => {
    expect(computeTrayState({ online: true, pending: 0, activeSessions: 0, lang: 'en' }).icon).toBe('normal');
    const off = computeTrayState({ online: false, pending: 3, activeSessions: 2, lang: 'en' });
    expect(off.icon).toBe('offline');
    expect(off.pauseEnabled).toBe(false);
    expect(off.items.quit).toBe('Quit');
  });
  it('detects language', () => {
    expect(detectLang('es-CO')).toBe('es');
    expect(detectLang('en_US.UTF-8')).toBe('en');
    expect(detectLang(undefined)).toBe('en');
  });
});

describe('config', () => {
  it('validates shortcuts', () => {
    expect(isValidShortcut('CommandOrControl+Shift+A')).toBe(true);
    expect(isValidShortcut('A')).toBe(false);
    expect(isValidShortcut('Shift+Ctrl')).toBe(false);
    expect(isValidShortcut('Foo+A')).toBe(false);
  });
  it('falls back to the default shortcut', () => {
    expect(parseDesktopConfig({ desktop: { shortcut: 'Alt+K', lang: 'es' } })).toEqual({ shortcut: 'Alt+K', lang: 'es' });
    expect(parseDesktopConfig({ desktop: { shortcut: 'bad' } })).toEqual({ shortcut: DEFAULT_SHORTCUT });
    expect(parseDesktopConfig(null)).toEqual({ shortcut: DEFAULT_SHORTCUT });
  });
  it('resolves port and loopback urls', () => {
    expect(resolvePort({ AGENTCITY_PORT: '5000' })).toBe(5000);
    expect(resolvePort({ AGENTCITY_PORT: 'x' })).toBe(4317);
    expect(engineBase(4317)).toBe('http://127.0.0.1:4317');
    expect(isLoopbackUrl('http://example.com')).toBe(false);
    expect(isLoopbackUrl('http://localhost:4317')).toBe(true);
  });
});

describe('EngineClient', () => {
  const fake = (routes: Record<string, unknown>, calls: string[] = []): FetchLike => async (url, init) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    calls.push(key);
    if (!(key in routes)) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => routes[key] };
  };

  it('rejects non-loopback engines', () => {
    expect(() => new EngineClient('http://10.0.0.1:4317')).toThrow();
  });
  it('detects a running engine for reuse', async () => {
    const c = new EngineClient('http://127.0.0.1:4317', fake({ 'GET /health': { ok: true, name: 'agentcity-engine' } }));
    expect(await c.isRunning()).toBe(true);
    const other = new EngineClient('http://127.0.0.1:4317', fake({ 'GET /health': { ok: true, name: 'something-else' } }));
    expect(await other.isRunning()).toBe(false);
    const down = new EngineClient('http://127.0.0.1:4317', async () => { throw new Error('ECONNREFUSED'); });
    expect(await down.isRunning()).toBe(false);
  });
  it('pauses only active sessions', async () => {
    const calls: string[] = [];
    const c = new EngineClient('http://127.0.0.1:4317', fake({
      'GET /sessions': [{ id: 's1' }, { id: 's2', endedAt: 'x' }, { id: 's3', paused: true }, { id: 's4' }],
      'POST /sessions/s1/control': { ok: true },
    }, calls));
    expect(await c.pauseAll()).toEqual(['s1']);
    expect(calls).toContain('POST /sessions/s4/control');
  });
  it('reads approvals', async () => {
    const c = new EngineClient('http://127.0.0.1:4317', fake({ 'GET /approvals': [approval('z')] }));
    expect((await c.approvals())[0]?.requestId).toBe('z');
  });
});
