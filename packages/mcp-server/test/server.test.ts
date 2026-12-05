import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { AgentEventSchema, type AgentEvent } from '@agent-city/spec';
import { compactLessons, createServer } from '../src/index.js';

type State = { events: AgentEvent[]; lessons: unknown[]; preTool: { event: AgentEvent; requireHuman?: boolean }[]; queries: string[]; decision: 'allow' | 'deny'; cut?: boolean };
let state: State;
let srv: http.Server;
let url: string;

beforeEach(async () => {
  state = { events: [], lessons: [], preTool: [], queries: [], decision: 'deny' };
  srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const json = (o: unknown, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      const u = new URL(req.url ?? '/', 'http://x');
      if (u.pathname === '/events') { const b = JSON.parse(body); state.events.push(...(Array.isArray(b) ? b : [b])); return json({ accepted: 1, rejected: 0 }); }
      if (u.pathname === '/hooks/pre-tool') { state.preTool.push(JSON.parse(body)); if (state.cut) return req.socket.destroy(); return json({ decision: state.decision, reason: 'policy no-rm' }); }
      if (u.pathname === '/lessons' && req.method === 'GET') {
        state.queries.push(u.search);
        return json([{ id: 'L1', text: 'Use vi.useFakeTimers', tags: ['vitest'], source: { tool: 'cursor' }, evidence: 'pnpm test ok', verified: true, score: 0.9, uses: 1, createdAt: '', updatedAt: '' }]);
      }
      if (u.pathname === '/lessons' && req.method === 'POST') { const b = JSON.parse(body); state.lessons.push(b); return json({ id: 'L2', score: 1, ...b }); }
      json({ error: 'nf' }, 404);
    });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
});
afterEach(async () => { srv.closeAllConnections(); await new Promise((r) => srv.close(r)); });

async function connect(u = url) {
  const { server, identity } = createServer({ url: u, source: 'claude-code', sessionId: 's1', project: 'demo', requestTimeoutMs: 2000 });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  return { client, identity };
}
const textOf = (r: unknown) => ((r as { content: { text: string }[] }).content[0]!.text);

describe('mcp-server', () => {
  it('lists the five tools with short English descriptions (they travel with every request)', async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['aceptar_propuesta', 'consultar_memoria', 'pedir_aprobacion', 'recordar', 'reportar_paso', 'reportar_plan']);
    expect(tools.find((t) => t.name === 'recordar')!.description).toMatch(/verified/);
    // token budget: all tool schemas together stay small
    expect(JSON.stringify(tools).length).toBeLessThan(4500);
    // An agent must never be able to edit or delete memory (only people, from the UI or CLI).
    expect(tools.some((t) => /borrar|olvidar|delete|remove|forget|edit|editar/i.test(t.name))).toBe(false);
  });

  it('compactLessons gives one short line per lesson and caps the count', () => {
    const l = (i: number) => ({ id: `L${i}`, text: `lesson ${i}`, tags: ['t'], score: 3, uses: 0, evidence: `pnpm test ok
— sealed ${i}`, verified: true, source: { tool: 'cursor' }, createdAt: '', updatedAt: '' });
    const out = compactLessons([l(1), l(2), l(3)], 2);
    expect(out.split('\n')).toEqual(['- (3★ cursor) lesson 1 [t] | proof: pnpm test ok | id L1', '- (3★ cursor) lesson 2 [t] | proof: pnpm test ok | id L2', '(+1 more; raise limit)']);
  });

  it('consultar_memoria queries /lessons', async () => {
    const { client } = await connect();
    const r = await client.callTool({ name: 'consultar_memoria', arguments: { query: 'timers' } });
    expect(r.isError).toBeFalsy();
    expect(textOf(r)).toContain('vi.useFakeTimers');
    expect(state.queries[0]).toContain('q=timers');
    expect(state.queries[0]).toContain('project=demo');
  });

  it('recordar rejects unverified and stores verified', async () => {
    const { client } = await connect();
    const bad = await client.callTool({ name: 'recordar', arguments: { text: 'x', evidence: 'none', verified: false } });
    expect(bad.isError).toBe(true);
    expect(state.lessons).toHaveLength(0);
    const ok = await client.callTool({ name: 'recordar', arguments: { text: 'Use X', evidence: 'pnpm test: 4 passed', verified: true, tags: ['t'] } });
    expect(ok.isError).toBeFalsy();
    expect(state.lessons[0]).toMatchObject({ text: 'Use X', verified: true, source: { tool: 'claude-code', sessionId: 's1' } });
  });

  it('pedir_aprobacion returns the engine decision', async () => {
    const { client } = await connect();
    const r = await client.callTool({ name: 'pedir_aprobacion', arguments: { action: 'Bash', target: 'rm -rf build' } });
    expect(textOf(r)).toMatch(/^deny/);
    const ev = state.preTool[0]!.event;
    expect(AgentEventSchema.safeParse(ev).success).toBe(true);
    expect(ev).toMatchObject({ kind: 'approval.request', source: { tool: 'claude-code' }, step: { category: 'execute', target: 'rm -rf build' } });
    expect(state.preTool[0]!.requireHuman).toBe(true);
  });

  it('pedir_aprobacion is not approved when the request is cut without a decision', async () => {
    state.cut = true;
    const { client } = await connect();
    const r = await client.callTool({ name: 'pedir_aprobacion', arguments: { action: 'Bash', target: 'rm -rf build' } });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toMatch(/^deny: AgentCity no recibió decisión/);
  });

  it('reportar_paso does not send requireHuman', async () => {
    const { client } = await connect();
    await client.callTool({ name: 'reportar_paso', arguments: { action: 'Edit', target: 'a.ts' } });
    expect(state.preTool).toHaveLength(0);
    expect(JSON.stringify(state.events)).not.toContain('requireHuman');
  });

  it('reportar_paso and reportar_plan post valid events', async () => {
    const { client } = await connect();
    await client.callTool({ name: 'reportar_paso', arguments: { action: 'Edit', target: 'a.ts' } });
    await client.callTool({ name: 'reportar_paso', arguments: { action: 'Edit', target: 'a.ts', status: 'ok', summary: 'done' } });
    await client.callTool({ name: 'reportar_plan', arguments: { nodes: [{ id: 'n1', label: 'Fix', state: 'active' }] } });
    const kinds = state.events.map((e) => e.kind);
    expect(kinds).toEqual(['step.start', 'step.end', 'plan.update']);
    for (const e of state.events) expect(AgentEventSchema.safeParse(e).success).toBe(true);
    expect(state.events[1]!.step).toMatchObject({ category: 'write', status: 'ok' });
  });

  it('returns readable errors when the engine is down', async () => {
    const { client } = await connect('http://127.0.0.1:1');
    for (const [name, args] of [
      ['consultar_memoria', { query: 'x' }],
      ['recordar', { text: 'x', evidence: 'e', verified: true }],
      ['pedir_aprobacion', { action: 'Bash', target: 'ls' }],
      ['reportar_paso', { action: 'Read' }],
    ] as const) {
      const r = await client.callTool({ name, arguments: args });
      expect(r.isError).toBe(true);
      expect(textOf(r)).toMatch(/unreachable/);
    }
  });

  it('identity defaults from env', () => {
    process.env.AGENTCITY_SOURCE = 'cursor';
    try {
      const { identity } = createServer({ url });
      expect(identity.tool).toBe('cursor');
      expect(identity.sessionId).toBeTruthy();
    } finally { delete process.env.AGENTCITY_SOURCE; }
  });
});
