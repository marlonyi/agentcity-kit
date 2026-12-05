import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createEvent, type AgentEvent } from '@agent-city/spec';
import { startEngine, startMobileApprovals, toMobileApproval, type EngineHandle } from '../src/index.js';

let home: string;
let engine: EngineHandle | undefined;
const TOKEN = 'test-token-0123456789abcdefghijklmnop';

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-mobile-'));
  process.env.AGENTCITY_HOME = home;
});
afterEach(async () => {
  await engine?.close();
  engine = undefined;
  fs.rmSync(home, { recursive: true, force: true });
});

const ev = (over: Partial<AgentEvent> = {}): AgentEvent =>
  createEvent({ source: { tool: 'claude-code' }, session: { id: 's1', project: 'demo' }, agent: { id: 'main' }, kind: 'step.start', ...over });

async function boot(): Promise<{ api: string; mobile: string }> {
  engine = await startEngine({ port: 0, home, forceMemoryStore: true, mobile: { host: '127.0.0.1', token: TOKEN } });
  return { api: `http://127.0.0.1:${engine.port}`, mobile: `http://127.0.0.1:${engine.mobile!.port}` };
}
const auth = { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };

async function pendingOn(mobile: string): Promise<{ requestId: string; target?: string; tool: string }[]> {
  for (let i = 0; i < 100; i++) {
    const list = (await (await fetch(`${mobile}/api/approvals`, { headers: auth })).json()) as { requestId: string; tool: string }[];
    if (list.length) return list;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('no pending approval');
}

describe('mobile approvals', () => {
  it('is off unless asked for', async () => {
    engine = await startEngine({ port: 0, home, forceMemoryStore: true });
    expect(engine.mobile).toBeUndefined();
  });

  it('serves the page with a CSP nonce and no token in it', async () => {
    const { mobile } = await boot();
    const r = await fetch(`${mobile}/`);
    expect(r.status).toBe(200);
    const csp = r.headers.get('content-security-policy')!;
    const nonce = /nonce-([^']+)/.exec(csp)![1]!;
    const html = await r.text();
    expect(html).toContain(`nonce="${nonce}"`);
    expect(html).not.toContain('__NONCE__');
    expect(html).not.toContain(TOKEN);
    expect(engine!.mobile!.urls.every((u) => u.endsWith(`/#t=${TOKEN}`))).toBe(true);
  });

  it('rejects API calls without the token, locks that client after repeated failures, never the valid token', async () => {
    const { mobile } = await boot();
    expect((await fetch(`${mobile}/api/approvals`)).status).toBe(401);
    const statuses: number[] = [];
    for (let i = 0; i < 10; i++) statuses.push((await fetch(`${mobile}/api/approvals`, { headers: { authorization: 'Bearer nope' } })).status);
    expect(statuses.at(-1)).toBe(429);
    expect((await fetch(`${mobile}/api/approvals`, { headers: { authorization: 'Bearer nope' } })).status).toBe(429);
    // a device without the token cannot lock out the phone that has it
    expect((await fetch(`${mobile}/api/approvals`, { headers: auth })).status).toBe(200);
  });

  it('rejects oversized bodies without hanging', async () => {
    const { mobile } = await boot();
    const r = await fetch(`${mobile}/api/approvals/x`, { method: 'POST', headers: auth, body: JSON.stringify({ decision: 'deny', pad: 'x'.repeat(10_000) }) })
      .then((x) => x.status, () => 'closed');
    expect([400, 'closed']).toContain(r);
  });

  it('frees the engine (lock and store) when the phone port is busy', async () => {
    const blocker = await startMobileApprovals({ list: () => [], decide: () => false }, { host: '127.0.0.1' });
    try {
      await expect(startEngine({ port: 0, home, forceMemoryStore: true, mobile: { host: '127.0.0.1', port: blocker.port } })).rejects.toThrow();
      engine = await startEngine({ port: 0, home, forceMemoryStore: true });
      expect(engine.port).toBeGreaterThan(0);
    } finally {
      await blocker.close();
    }
  });

  it('never exposes the engine API (events, memory, hooks)', async () => {
    const { mobile } = await boot();
    for (const p of ['/events', '/lessons', '/sessions', '/hooks/pre-tool', '/api/lessons', '/api/events']) {
      expect((await fetch(`${mobile}${p}`, { headers: auth })).status).toBe(404);
    }
  });

  it('lists a pending approval and decides it from the phone', async () => {
    const { api, mobile } = await boot();
    const hook = fetch(`${api}/hooks/pre-tool`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requireHuman: true, event: ev({ step: { action: 'Bash', category: 'execute', target: 'npm publish' } }) }),
    }).then((r) => r.json());
    const [item] = await pendingOn(mobile);
    expect(item).toMatchObject({ tool: 'claude-code', target: 'npm publish' });

    const bad = await fetch(`${mobile}/api/approvals/${item!.requestId}`, { method: 'POST', headers: auth, body: JSON.stringify({ decision: 'maybe' }) });
    expect(bad.status).toBe(400);
    const ok = await fetch(`${mobile}/api/approvals/${item!.requestId}`, { method: 'POST', headers: auth, body: JSON.stringify({ decision: 'deny' }) });
    expect(ok.status).toBe(200);
    expect((await hook).decision).toBe('deny');
    const events = (await (await fetch(`${api}/sessions/s1/events`)).json()) as AgentEvent[];
    expect(events.find((e) => e.kind === 'approval.result')?.approval).toMatchObject({ decision: 'deny', by: 'mobile' });

    const again = await fetch(`${mobile}/api/approvals/${item!.requestId}`, { method: 'POST', headers: auth, body: JSON.stringify({ decision: 'allow' }) });
    expect(again.status).toBe(404);
  });

  it('closes together with the engine', async () => {
    const { mobile } = await boot();
    await engine!.close();
    engine = undefined;
    await expect(fetch(`${mobile}/`)).rejects.toThrow();
  });
});

describe('toMobileApproval', () => {
  it('keeps only what the phone needs and redacts secrets', () => {
    const out = toMobileApproval({
      requestId: 'r1', createdAt: '2026-11-29T00:00:00.000Z',
      event: ev({ step: { action: 'Bash', category: 'execute', target: 'curl -H "Authorization: Bearer sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789"' } }),
    });
    expect(Object.keys(out).sort()).toEqual(['action', 'category', 'createdAt', 'project', 'requestId', 'target', 'tool']);
    expect(out.target).not.toContain('sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789');
  });
});

describe('startMobileApprovals', () => {
  it('generates a strong random token per start', async () => {
    const deps = { list: () => [], decide: () => false };
    const a = await startMobileApprovals(deps, { host: '127.0.0.1' });
    const b = await startMobileApprovals(deps, { host: '127.0.0.1' });
    try {
      expect(a.token).not.toBe(b.token);
      expect(Buffer.from(a.token, 'base64url').length).toBe(32);
    } finally {
      await a.close();
      await b.close();
    }
  });
});
