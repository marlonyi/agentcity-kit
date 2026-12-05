import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createEvent, type AgentEvent, type SessionSummary } from '@agent-city/spec';
import { checkSyncUrl, startEngine, type EngineHandle } from '@agent-city/engine';
import { ANA, BETO, bootServer, deviceFor, type Env } from './helpers.js';

let env: Env | undefined;
const engines: EngineHandle[] = [];
const homes: string[] = [];
afterEach(async () => {
  for (const e of engines.splice(0)) await e.close();
  for (const h of homes.splice(0)) fs.rmSync(h, { recursive: true, force: true });
  await env?.close();
  env = undefined;
});

async function engineWith(url: string, token: string): Promise<{ e: EngineHandle; base: string }> {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-sync-'));
  homes.push(home);
  const e = await startEngine({ port: 0, home, forceMemoryStore: true, sync: { url, token }, syncDeps: { flushMs: 20 } });
  engines.push(e);
  return { e, base: `http://127.0.0.1:${e.port}` };
}
const ev = (over: Partial<AgentEvent> = {}): AgentEvent => createEvent({
  source: { tool: 'cursor' }, session: { id: 's1', project: 'tienda', cwd: '/home/ana/secret' }, agent: { id: 'main', role: 'coder' },
  kind: 'step.start', step: { action: 'Bash', category: 'execute', target: 'npm publish --otp 123456' }, ...over,
});
const until = async <T>(fn: () => Promise<T | undefined>, ms = 5000): Promise<T> => {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v !== undefined) return v; if (Date.now() > end) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 30)); }
};
const sessions = async (base: string): Promise<SessionSummary[]> => (await (await fetch(`${base}/sessions`)).json()) as SessionSummary[];

describe('engine ⇄ team server sync', () => {
  it("shows a teammate's agents through the server: reduced, read-only, never stored", async () => {
    env = await bootServer();
    const ana = await deviceFor(env, ANA);
    const beto = await deviceFor(env, BETO);
    const A = await engineWith(env.base, ana.token);
    const B = await engineWith(env.base, beto.token);
    await until(async () => ((await (await fetch(`${B.base}/sync`)).json()) as { state: string }).state === 'live' ? true : undefined);

    await fetch(`${A.base}/events`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ev()) });
    const s = await until(async () => (await sessions(B.base)).find((x) => x.peer === 'ana'));
    expect(s).toMatchObject({ id: 'peer:srv:ana:s1', project: 'tienda', tool: 'cursor', peer: 'ana' });
    expect(s.cwd).toBeUndefined();

    // Beto's engine keeps nothing of it
    expect(await (await fetch(`${B.base}/sessions/${encodeURIComponent('peer:srv:ana:s1')}/events`)).json()).toEqual([]);
    expect(await (await fetch(`${B.base}/audit?format=jsonl`)).text()).not.toContain('peer:ana');
    // and Ana does not see herself as a teammate
    expect((await sessions(A.base)).every((x) => !x.peer)).toBe(true);
    const st = (await (await fetch(`${A.base}/sync`)).json()) as { sent: number };
    expect(st.sent).toBeGreaterThanOrEqual(1);
  });

  it('stops and reports when the device token is revoked', async () => {
    env = await bootServer();
    const ana = await deviceFor(env, ANA);
    const A = await engineWith(env.base, ana.token);
    await until(async () => ((await (await fetch(`${A.base}/sync`)).json()) as { state: string }).state === 'live' ? true : undefined);
    await fetch(`${env.base}/api/tokens/${ana.tokenId}`, { method: 'DELETE', headers: { cookie: ana.cookie, 'x-agentcity-csrf': ana.csrf } });
    const st = await until(async () => {
      const s = (await (await fetch(`${A.base}/sync`)).json()) as { state: string; error?: string };
      return s.state === 'unauthorized' ? s : undefined;
    });
    expect(st.error).toMatch(/revoked/);
    // the engine keeps working for local agents
    expect((await fetch(`${A.base}/events`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ev()) })).status).toBe(200);
  });

  it('a server that is down never blocks hooks', async () => {
    const A = await engineWith('http://127.0.0.1:1', 'acs_whatever');
    const t0 = Date.now();
    const r = await fetch(`${A.base}/hooks/pre-tool`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ev({ step: { action: 'Read', category: 'read' } })),
    });
    expect((await r.json() as { decision: string }).decision).toBe('allow');
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it('only accepts https server URLs (http only on this machine)', () => {
    expect(checkSyncUrl('https://agentcity.example.com')).toBeNull();
    expect(checkSyncUrl('http://localhost:8443')).toBeNull();
    expect(checkSyncUrl('http://agentcity.example.com')).toMatch(/https/);
  });
});
