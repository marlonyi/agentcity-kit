import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createEvent, type AgentEvent, type PendingApproval, type ServerMessage } from '@agent-city/spec';
import { createPolicyEngine, defaultPolicies, startEngine, type EngineHandle } from '../src/index.js';

let home: string;
let engine: EngineHandle;
let base: string;

async function boot(opts: { approvalTimeoutMs?: number; forceMemoryStore?: boolean; staticDir?: string } = {}): Promise<void> {
  engine = await startEngine({ port: 0, home, ...opts });
  base = `http://127.0.0.1:${engine.port}`;
}

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-engine-'));
  process.env.AGENTCITY_HOME = home;
});
afterEach(async () => {
  await engine?.close();
  fs.rmSync(home, { recursive: true, force: true });
});

const ev = (over: Partial<AgentEvent> = {}): AgentEvent =>
  createEvent({ source: { tool: 'claude-code' }, session: { id: 's1', project: 'demo' }, agent: { id: 'main' }, kind: 'step.start', ...over });

async function post(p: string, body: unknown, method = 'POST'): Promise<{ status: number; json: any }> {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json() };
}
const get = async (p: string): Promise<any> => (await fetch(base + p)).json();
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function waitFor<T>(fn: () => Promise<T | undefined>, ms = 2000): Promise<T> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v !== undefined) return v;
    await sleep(20);
  }
  throw new Error('timeout waiting');
}

describe.each([false, true])('engine (memory store: %s)', (forceMemoryStore) => {
  it('health, ingests events and builds sessions + replay', async () => {
    await boot({ forceMemoryStore });
    expect(engine.storeKind).toBe(forceMemoryStore ? 'memory' : 'sqlite');
    expect((await get('/health')).name).toBe('agentcity-engine');
    const r = await post('/events', [ev({ kind: 'session.start' }), ev({ step: { action: 'Read', category: 'read', target: 'a.ts' } })]);
    expect(r.json).toEqual({ accepted: 2, rejected: 0 });
    const sessions = await get('/sessions');
    expect(sessions[0]).toMatchObject({ id: 's1', tool: 'claude-code', project: 'demo', eventCount: 2, agents: ['main'] });
    expect(await get('/sessions/s1/events')).toHaveLength(2);
    expect(fs.readFileSync(path.join(home, 'replays', 's1.jsonl'), 'utf8').trim().split('\n')).toHaveLength(2);
  });

  it('rejects invalid events without crashing', async () => {
    await boot({ forceMemoryStore });
    const r = await post('/events', [{ nope: true }, ev(), 'x']);
    expect(r.json).toEqual({ accepted: 1, rejected: 2 });
    const bad = await fetch(base + '/events', { method: 'POST', body: '{not json' });
    expect(bad.status).toBe(400);
    expect((await get('/health')).ok).toBe(true);
  });

  it('redacts secrets before storing', async () => {
    await boot({ forceMemoryStore });
    const raw = { ...ev(), step: { action: 'Bash', category: 'execute', target: 'export API_KEY=supersecret123 && echo sk-ant-abcdefghijklmnop' } };
    await post('/events', raw);
    const stored = JSON.stringify(await get('/sessions/s1/events'));
    expect(stored).not.toContain('supersecret123');
    expect(stored).not.toContain('sk-ant-abcdefghijklmnop');
    expect(stored).toContain('[REDACTED]');
  });

  it('learning routes: brief, proposals, maintenance and impact', async () => {
    await boot({ forceMemoryStore });
    // autoLearn is on by default (it promotes lessons itself); proposals only exist when it is off
    expect((await post('/learning/config', { autoLearn: false }, 'PUT')).status).toBe(200);
    const l = await post('/lessons', { text: 'Usar pnpm --filter', evidence: 'pnpm test ok', verified: true, project: 'demo', source: { tool: 'cli' } });
    const b = await post('/lessons/brief', { sessionId: 's9', project: 'demo' });
    expect(b.json.ids).toEqual([l.json.id]);
    expect((await post('/lessons/brief', {})).status).toBe(400);
    const step = (status: string, action = 'Bash', category = 'execute', target = 'pnpm test') =>
      post('/events', { ...ev(), kind: 'step.end', step: { action, category, target, status } });
    await step('error'); await step('ok', 'Edit', 'write', 'src/a.ts'); await step('ok');
    const props = await get('/lessons/proposals');
    expect(props).toHaveLength(1);
    // an agent must write a real cause and stay in its project
    expect((await post(`/lessons/proposals/${props[0].id}/accept`, { by: 'agent', project: 'demo', text: 'corto' })).status).toBe(422);
    expect((await post(`/lessons/proposals/${props[0].id}/accept`, { by: 'agent', project: 'otro', text: 'La causa era un redondeo mal hecho' })).status).toBe(403);
    expect(await get('/lessons/proposals?project=demo&recent=1')).toHaveLength(1);
    expect(await get('/lessons/proposals?project=otro')).toHaveLength(0);
    const acc = await post(`/lessons/proposals/${props[0].id}/accept`, { text: 'La causa era X' });
    expect(acc.json).toMatchObject({ text: 'La causa era X', verified: true, project: 'demo' });
    expect(await get('/lessons/proposals')).toHaveLength(0);
    expect((await post('/lessons/maintain', {})).json).toMatchObject({ merged: 0 });
    expect(await get('/memory/impact')).toMatchObject({ enough: false });
  });

  it('lessons: rejects unverified, stores verified, searches and feedback', async () => {
    await boot({ forceMemoryStore });
    const input = { text: 'Use pnpm --filter for package scripts', tags: ['pnpm'], source: { tool: 'claude-code', sessionId: 's1' }, evidence: 'pnpm test: 12 passed' };
    expect((await post('/lessons', { ...input, verified: false })).status).toBe(400);
    expect((await post('/lessons', { ...input, verified: true, evidence: '' })).status).toBe(400);
    // an agent's lesson needs a passing test run recorded by the engine
    expect((await post('/lessons', { ...input, verified: true })).status).toBe(422);
    await post('/events', { ...ev(), kind: 'step.end', step: { action: 'Bash', category: 'execute', target: 'pnpm test', status: 'ok' } });
    const ok = await post('/lessons', { ...input, verified: true });
    expect(ok.json.evidence).toContain('verificado por AgentCity: `pnpm test` ok');
    expect(ok.status).toBe(200);
    expect(ok.json.verified).toBe(true);
    expect(await get('/lessons?q=PNPM')).toHaveLength(1);
    expect(await get('/lessons?q=' + encodeURIComponent('cómo usar los scripts de un paquete'))).toHaveLength(1);
    expect(await get('/lessons?q=nothing')).toHaveLength(0);
    const fb = await post(`/lessons/${ok.json.id}/feedback`, { helped: true });
    expect(fb.json).toMatchObject({ score: 2, uses: 1 });
    const evs: AgentEvent[] = await get('/sessions/s1/events');
    expect(evs.some((e) => e.kind === 'lesson.write')).toBe(true);
  });
});

describe('pre-tool and approvals', () => {
  it('allows safe actions immediately', async () => {
    await boot();
    const r = await post('/hooks/pre-tool', { event: ev({ step: { action: 'Read', category: 'read', target: 'src/a.ts' } }) });
    expect(r.json.decision).toBe('allow');
  });

  it('ask -> allow via HTTP decision', async () => {
    await boot({ approvalTimeoutMs: 5000 });
    const pending = post('/hooks/pre-tool', { event: ev({ step: { action: 'Bash', category: 'execute', target: 'rm -rf build' } }) });
    const list = await waitFor(async () => {
      const l: PendingApproval[] = await get('/approvals');
      return l.length ? l : undefined;
    });
    expect(list[0]!.policyId).toBe('ask-dangerous-commands');
    expect((await post(`/approvals/${list[0]!.requestId}`, { decision: 'allow', by: 'tester' })).json).toEqual({ ok: true });
    const r = await pending;
    expect(r.json).toMatchObject({ decision: 'allow', requestId: list[0]!.requestId });
    const kinds = ((await get('/sessions/s1/events')) as AgentEvent[]).map((e) => e.kind);
    expect(kinds).toEqual(expect.arrayContaining(['approval.request', 'approval.result']));
    expect(await get('/approvals')).toHaveLength(0);
  });

  it('requireHuman turns a policy allow into a pending human approval', async () => {
    await boot({ approvalTimeoutMs: 5000 });
    const pending = post('/hooks/pre-tool', { requireHuman: true, event: ev({ step: { action: 'Read', category: 'read', target: 'src/a.ts' } }) });
    const list = await waitFor(async () => {
      const l: PendingApproval[] = await get('/approvals');
      return l.length ? l : undefined;
    });
    expect(list[0]!.reason).toMatch(/explicitly requested human approval/);
    await post(`/approvals/${list[0]!.requestId}`, { decision: 'deny', by: 'tester', reason: 'no' });
    expect((await pending).json).toMatchObject({ decision: 'deny', requestId: list[0]!.requestId, reason: 'no' });
    const req = ((await get('/sessions/s1/events')) as AgentEvent[]).find((e) => e.kind === 'approval.request');
    expect(req?.approval?.reason).toMatch(/explicitly requested/);
  });

  it('requireHuman with a policy deny still denies; without the flag allow is immediate', async () => {
    await boot({ approvalTimeoutMs: 5000 });
    await post('/policies', [{ id: 'no-rm', category: 'execute', target: 'rm ', decision: 'deny' }], 'PUT');
    const d = await post('/hooks/pre-tool', { requireHuman: true, event: ev({ step: { action: 'Bash', category: 'execute', target: 'rm x' } }) });
    expect(d.json).toMatchObject({ decision: 'deny', policyId: 'no-rm' });
    const a = await post('/hooks/pre-tool', { event: ev({ step: { action: 'Read', category: 'read', target: 'a.ts' } }) });
    expect(a.json.decision).toBe('allow');
    expect(a.json.requestId).toBeUndefined();
  });

  it('a second engine on the same home fails; a stale lock is replaced; close removes it', async () => {
    await boot();
    const lockFile = path.join(home, 'engine.lock');
    expect(JSON.parse(fs.readFileSync(lockFile, 'utf8'))).toMatchObject({ pid: process.pid, port: engine.port });
    await expect(startEngine({ port: 0, home })).rejects.toMatchObject({ code: 'ENGINE_LOCKED' });
    await engine.close();
    expect(fs.existsSync(lockFile)).toBe(false);
    fs.writeFileSync(lockFile, JSON.stringify({ pid: 2 ** 22 + 12345, port: 1 })); // dead pid
    await boot();
    expect(JSON.parse(fs.readFileSync(lockFile, 'utf8')).pid).toBe(process.pid);
  });

  it('ask -> deny on timeout', async () => {
    await boot({ approvalTimeoutMs: 100 });
    const r = await post('/hooks/pre-tool', { event: ev({ step: { action: 'Write', category: 'write', target: '/repo/.env' } }) });
    expect(r.json).toMatchObject({ decision: 'deny', reason: 'timeout', policyId: 'ask-secret-paths' });
  });

  it('pause holds pre-tool until resume; pause times out to deny', async () => {
    await boot({ approvalTimeoutMs: 3000 });
    await post('/events', ev({ kind: 'session.start' }));
    expect((await post('/sessions/s1/control', { type: 'pause' })).json).toEqual({ ok: true });
    expect((await get('/sessions'))[0].paused).toBe(true);
    let done = false;
    const p = post('/hooks/pre-tool', { event: ev({ step: { action: 'Read', category: 'read', target: 'a' } }) }).then((r) => ((done = true), r));
    await sleep(150);
    expect(done).toBe(false);
    await post('/sessions/s1/control', { type: 'resume' });
    expect((await p).json.decision).toBe('allow');
    await engine.close();
    await boot({ approvalTimeoutMs: 100 });
    await post('/sessions/s1/control', { type: 'pause' });
    const r = await post('/hooks/pre-tool', { event: ev({ step: { action: 'Read', category: 'read', target: 'a' } }) });
    expect(r.json).toMatchObject({ decision: 'deny', reason: 'timeout' });
  });

  it('prune marks node and denies steps on it', async () => {
    await boot();
    await post('/events', ev({ kind: 'plan.update', plan: { nodes: [{ id: 'n1', label: 'Refactor auth', state: 'active' }, { id: 'n2', parentId: 'n1', label: 'Edit login', state: 'pending' }] } }));
    expect((await post('/sessions/s1/control', { type: 'prune', nodeId: 'n1' })).status).toBe(200);
    const plans = ((await get('/sessions/s1/events')) as AgentEvent[]).filter((e) => e.kind === 'plan.update');
    expect(plans.at(-1)!.plan!.nodes.map((n) => n.state)).toEqual(['pruned', 'pruned']);
    const r = await post('/hooks/pre-tool', { event: ev({ step: { action: 'Edit', category: 'write', target: 'auth.ts', summary: 'Edit login form' } }) });
    expect(r.json.decision).toBe('deny');
  });

  it('PUT /policies persists to config.json', async () => {
    await boot();
    const ps = [{ id: 'deny-all', decision: 'deny' }];
    expect((await post('/policies', ps, 'PUT')).json).toEqual({ ok: true });
    expect(JSON.parse(fs.readFileSync(path.join(home, 'config.json'), 'utf8')).policies).toEqual(ps);
    expect((await post('/policies', [{ id: 1 }], 'PUT')).status).toBe(400);
    const r = await post('/hooks/pre-tool', { event: ev({ step: { action: 'Read', category: 'read' } }) });
    expect(r.json).toMatchObject({ decision: 'deny', policyId: 'deny-all' });
  });

  it('CORS only for localhost origins', async () => {
    await boot();
    const ok = await fetch(base + '/health', { headers: { origin: 'http://localhost:3000' } });
    expect(ok.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
    const bad = await fetch(base + '/health', { headers: { origin: 'https://evil.example' } });
    expect(bad.status).toBe(403);
  });

  it('pause + approval share a single deadline', async () => {
    await boot({ approvalTimeoutMs: 400 });
    await post('/sessions/s1/control', { type: 'pause' });
    const t0 = Date.now();
    const p = post('/hooks/pre-tool', { event: ev({ step: { action: 'Bash', category: 'execute', target: 'rm -rf build' } }) });
    await sleep(250);
    await post('/sessions/s1/control', { type: 'resume' });
    const r = await p;
    expect(r.json).toMatchObject({ decision: 'deny', reason: 'timeout' });
    expect(Date.now() - t0).toBeLessThan(700);
  });

  it('client disconnect resolves pending approval as deny', async () => {
    await boot({ approvalTimeoutMs: 5000 });
    const ws = new WebSocket(`ws://127.0.0.1:${engine.port}/ws`);
    const msgs: ServerMessage[] = [];
    ws.on('message', (d) => msgs.push(JSON.parse(String(d)) as ServerMessage));
    await waitFor(async () => (msgs.length ? true : undefined));
    const ac = new AbortController();
    const req = fetch(base + '/hooks/pre-tool', {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: ac.signal,
      body: JSON.stringify({ event: ev({ step: { action: 'Bash', category: 'execute', target: 'rm -rf build' } }) }),
    }).catch(() => undefined);
    await waitFor(async () => ((await get('/approvals')).length ? true : undefined));
    ac.abort();
    await req;
    await waitFor(async () => ((await get('/approvals')).length === 0 ? true : undefined));
    const res = await waitFor(async () => msgs.find((m) => m.type === 'approval.resolved'));
    expect(res).toMatchObject({ decision: 'deny', by: 'agentcity' });
    const results = ((await get('/sessions/s1/events')) as AgentEvent[]).filter((e) => e.kind === 'approval.result');
    expect(results.at(-1)!.approval).toMatchObject({ decision: 'deny', reason: 'client disconnected' });
    ws.close();
  });

  it('duplicate pre-tool event id is still evaluated', async () => {
    await boot({ approvalTimeoutMs: 100 });
    const e = ev({ step: { action: 'Bash', category: 'execute', target: 'rm -rf build' } });
    expect((await post('/hooks/pre-tool', { event: e })).json).toMatchObject({ decision: 'deny', reason: 'timeout' });
    expect((await post('/hooks/pre-tool', { event: e })).json).toMatchObject({ decision: 'deny', reason: 'timeout' });
  });

  it('rejects overly long regex in PUT /policies', async () => {
    await boot();
    expect((await post('/policies', [{ id: 'x', target: 'a'.repeat(501), decision: 'deny' }], 'PUT')).status).toBe(400);
  });

  it('prune: short label or partial id does not block; planNodeId does', async () => {
    await boot();
    await post('/events', ev({ kind: 'plan.update', plan: { nodes: [{ id: 'node-1', label: 'Auth', state: 'active' }] } }));
    await post('/sessions/s1/control', { type: 'prune', nodeId: 'node-1' });
    const step = (extra: Record<string, unknown>): Promise<{ json: any }> =>
      post('/hooks/pre-tool', { event: ev({ step: { action: 'Read', category: 'read', target: 'src/auth/node-12.ts', summary: 'Auth', ...extra } as any }) });
    expect((await step({})).json.decision).toBe('allow');
    expect((await step({ planNodeId: 'node-1' })).json.decision).toBe('deny');
  });

  it('rejects origin from another local port', async () => {
    await boot();
    const bad = await fetch(base + '/health', { headers: { origin: 'http://localhost:9999' } });
    expect(bad.status).toBe(403);
    const own = await fetch(base + '/health', { headers: { origin: `http://127.0.0.1:${engine.port}` } });
    expect(own.status).toBe(200);
  });

  it('serves static files with index.html fallback', async () => {
    const dir = path.join(home, 'web');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'index.html'), '<h1>city</h1>');
    await boot({ staticDir: dir });
    expect(await (await fetch(base + '/some/route')).text()).toBe('<h1>city</h1>');
    expect((await get('/health')).ok).toBe(true);
  });
});

describe('websocket', () => {
  it('sends hello and pushes events; decides approvals over WS', async () => {
    await boot({ approvalTimeoutMs: 5000 });
    await post('/events', ev({ kind: 'session.start' }));
    const ws = new WebSocket(`ws://127.0.0.1:${engine.port}/ws`);
    const msgs: ServerMessage[] = [];
    ws.on('message', (d) => msgs.push(JSON.parse(String(d)) as ServerMessage));
    await waitFor(async () => (msgs.length ? true : undefined));
    const hello = msgs[0]!;
    expect(hello.type).toBe('hello');
    if (hello.type === 'hello') {
      expect(hello.sessions).toHaveLength(1);
      expect(hello.recent).toHaveLength(1);
    }
    await post('/events', ev({ step: { action: 'Read', category: 'read' } }));
    await waitFor(async () => (msgs.some((m) => m.type === 'event') ? true : undefined));
    const pending = post('/hooks/pre-tool', { event: ev({ step: { action: 'Bash', category: 'execute', target: 'git push --force origin main' } }) });
    const ap = await waitFor(async () => msgs.find((m) => m.type === 'approval.pending'));
    if (ap.type !== 'approval.pending') throw new Error('unexpected');
    ws.send(JSON.stringify({ type: 'approval.decide', requestId: ap.approval.requestId, decision: { decision: 'deny', by: 'ui' } }));
    expect((await pending).json.decision).toBe('deny');
    await waitFor(async () => (msgs.some((m) => m.type === 'approval.resolved') ? true : undefined));
    ws.close();
  });
});

describe('policy engine', () => {
  const pe = createPolicyEngine(defaultPolicies());
  const decide = (category: string, target: string, action = 'Bash'): string =>
    pe.evaluate(ev({ step: { action, category: category as 'other', target } })).decision;
  it('flags secrets and dangerous commands only for write/execute', () => {
    expect(decide('write', 'C:\\repo\\.env')).toBe('ask');
    expect(decide('execute', 'cat .env.local')).toBe('ask');
    expect(decide('write', '.env.example')).toBe('allow');
    expect(decide('write', 'keys/server.pem')).toBe('ask');
    expect(decide('read', '.env')).toBe('allow');
    expect(decide('execute', 'rm -rf /')).toBe('ask');
    expect(decide('execute', 'psql -c "DROP TABLE users"')).toBe('ask');
    expect(decide('execute', 'git push origin main')).toBe('allow');
    expect(decide('execute', 'pnpm test')).toBe('allow');
    expect(decide('test', 'rm -rf tests')).toBe('ask');
    const long = createPolicyEngine([{ id: 'long', target: 'a'.repeat(501), decision: 'deny' }]);
    expect(long.evaluate(ev({ step: { action: 'x', category: 'other', target: 'a'.repeat(501) } })).decision).toBe('allow');
  });
  it('first match wins and invalid regex never matches', () => {
    const p = createPolicyEngine([{ id: 'bad', target: '(', decision: 'deny' }, { id: 'a', action: '^bash$', decision: 'deny' }]);
    expect(p.evaluate(ev({ step: { action: 'BASH', category: 'execute' } }))).toEqual({ decision: 'deny', policyId: 'a' });
    expect(p.evaluate(ev({ step: { action: 'Read', category: 'read' } }))).toEqual({ decision: 'allow' });
  });
});
