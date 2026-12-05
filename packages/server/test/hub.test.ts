import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createEvent, type AgentEvent } from '@agent-city/spec';
import { createSseParser } from '@agent-city/engine';
import type { TeamMessage } from '../src/index.js';
import { ANA, BETO, bootServer, deviceFor, type Env } from './helpers.js';

let env: Env | undefined;
afterEach(async () => { await env?.close(); env = undefined; });

const ev = (over: Partial<AgentEvent> = {}): AgentEvent => createEvent({
  source: { tool: 'claude-code' }, session: { id: 's1', project: 'tienda', cwd: '/home/ana/secret' }, agent: { id: 'main', role: 'coder' },
  kind: 'step.start', step: { action: 'Bash', category: 'execute', target: 'deploy --token sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789' }, ...over,
});
const post = (base: string, token: string, body: unknown) =>
  fetch(`${base}/api/events`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** Opens the stream and collects team messages until `close()`. */
async function listen(base: string, token: string): Promise<{ got: TeamMessage[]; status: number; ended: Promise<void>; close(): void }> {
  const ac = new AbortController();
  const res = await fetch(`${base}/api/stream`, { headers: { authorization: `Bearer ${token}` }, signal: ac.signal });
  const got: TeamMessage[] = [];
  const parse = createSseParser((d) => got.push(JSON.parse(d) as TeamMessage));
  const ended = (async () => {
    if (!res.body) return;
    const dec = new TextDecoder();
    try { for await (const c of res.body as unknown as AsyncIterable<Uint8Array>) parse(dec.decode(c, { stream: true })); } catch { /* aborted */ }
  })();
  return { got, status: res.status, ended, close: () => ac.abort() };
}
const until = async <T>(fn: () => T | undefined, ms = 3000): Promise<T> => {
  const end = Date.now() + ms;
  for (;;) { const v = fn(); if (v !== undefined) return v; if (Date.now() > end) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 20)); }
};

describe('team hub', () => {
  it("streams a member's events to the others: reduced, with the server's handle, never echoed", async () => {
    env = await bootServer();
    const ana = await deviceFor(env, ANA);
    const beto = await deviceFor(env, BETO);
    const sb = await listen(env.base, beto.token);
    const sa = await listen(env.base, ana.token);
    expect(sb.status).toBe(200);

    const r = await post(env.base, ana.token, [ev(), ev({ kind: 'step.end', step: { action: 'Bash', category: 'execute', status: 'ok' } })]);
    expect(await r.json()).toEqual({ accepted: 2, rejected: 0 });
    const m = await until(() => (sb.got.length >= 2 ? sb.got[0] : undefined));
    expect(m.handle).toBe('ana');
    const text = JSON.stringify(sb.got);
    for (const leak of ['deploy', 'sk-ant', '/home/ana', 'secret']) expect(text).not.toContain(leak);
    expect(m.event.step).toEqual({ action: 'Bash', category: 'execute' });
    await new Promise((x) => setTimeout(x, 100));
    expect(sa.got).toHaveLength(0); // Ana never receives her own events
    sa.close(); sb.close();
  });

  it('a member joining late gets the backlog of the others', async () => {
    env = await bootServer();
    const ana = await deviceFor(env, ANA);
    const beto = await deviceFor(env, BETO);
    await post(env.base, ana.token, [ev({ session: { id: 'early', project: 'web' } })]);
    const sb = await listen(env.base, beto.token);
    const m = await until(() => sb.got[0]);
    expect(m).toMatchObject({ handle: 'ana', event: { session: { id: 'early', project: 'web' } } });
    sb.close();
  });

  it('rejects forged teammate fields and bad tokens; limits batch size and rate', async () => {
    env = await bootServer();
    const ana = await deviceFor(env, ANA);
    expect(await (await post(env.base, ana.token, [{ ...ev(), peer: { handle: 'beto' } }, ev({ session: { id: 'peer:beto:x' } })])).json())
      .toEqual({ accepted: 0, rejected: 2 });
    expect((await post(env.base, 'acs_nope', [ev()])).status).toBe(401);
    expect((await fetch(`${env.base}/api/stream`)).status).toBe(401);
    expect((await post(env.base, ana.token, Array.from({ length: 201 }, () => ev()))).status).toBe(400);
    const statuses: number[] = [];
    for (let i = 0; i < 3; i++) statuses.push((await post(env.base, ana.token, Array.from({ length: 50 }, () => ev()))).status);
    expect(statuses).toContain(429);
  });

  it('revoking a device token or deactivating a member ends their stream at once', async () => {
    env = await bootServer();
    const ana = await deviceFor(env, ANA);
    const beto = await deviceFor(env, BETO);
    const sb = await listen(env.base, beto.token);
    const revoke = await fetch(`${env.base}/api/tokens/${beto.tokenId}`, { method: 'DELETE', headers: { cookie: beto.cookie, 'x-agentcity-csrf': beto.csrf } });
    expect(revoke.status).toBe(200);
    await sb.ended;
    expect((await post(env.base, beto.token, [ev()])).status).toBe(401);

    const beto2 = await deviceFor(env, BETO);
    const sb2 = await listen(env.base, beto2.token);
    const users = (await (await fetch(`${env.base}/api/users`, { headers: { cookie: ana.cookie } })).json()) as { id: string; handle: string }[];
    const id = users.find((u) => u.handle === 'beto')!.id;
    await fetch(`${env.base}/api/users/${id}/active`, {
      method: 'POST', headers: { cookie: ana.cookie, 'x-agentcity-csrf': ana.csrf, 'content-type': 'application/json' }, body: JSON.stringify({ active: false }),
    });
    await sb2.ended;
  });

  it('caps streams per person (3)', async () => {
    env = await bootServer();
    const ana = await deviceFor(env, ANA);
    const open = await Promise.all([1, 2, 3].map(() => listen(env!.base, ana.token)));
    expect(open.map((s) => s.status)).toEqual([200, 200, 200]);
    expect((await fetch(`${env.base}/api/stream`, { headers: { authorization: `Bearer ${ana.token}` } })).status).toBe(429);
    for (const s of open) s.close();
  });

  it('a token revoked while its POST body is still arriving publishes nothing', async () => {
    env = await bootServer();
    const ana = await deviceFor(env, ANA);
    const beto = await deviceFor(env, BETO);
    const sb = await listen(env.base, beto.token);
    const http = await import('node:http');
    const url = new URL(`${env.base}/api/events`);
    const body = JSON.stringify([ev()]);
    const status = new Promise<number>((resolve) => {
      const req = http.request({ host: url.hostname, port: url.port, path: url.pathname, method: 'POST',
        headers: { authorization: `Bearer ${ana.token}`, 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } },
      (res) => { res.resume(); resolve(res.statusCode ?? 0); });
      req.write(body.slice(0, 10)); // the server is now waiting for the rest
      setTimeout(() => {
        void fetch(`${env!.base}/api/tokens/${ana.tokenId}`, { method: 'DELETE', headers: { cookie: ana.cookie, 'x-agentcity-csrf': ana.csrf } })
          .then(() => req.end(body.slice(10)));
      }, 100);
    });
    expect(await status).toBe(401);
    await new Promise((r) => setTimeout(r, 100));
    expect(sb.got).toHaveLength(0);
    sb.close();
  });

  it('browser sessions and device tokens never stand in for each other', async () => {
    env = await bootServer();
    const ana = await deviceFor(env, ANA);
    expect((await fetch(`${env.base}/api/events`, { method: 'POST', headers: { cookie: ana.cookie, 'x-agentcity-csrf': ana.csrf }, body: '[]' })).status).toBe(401);
    expect((await fetch(`${env.base}/api/stream`, { headers: { cookie: ana.cookie } })).status).toBe(401);
    expect((await fetch(`${env.base}/api/tokens`, { headers: { authorization: `Bearer ${ana.token}` } })).status).toBe(401);
    expect((await fetch(`${env.base}/api/users`, { headers: { authorization: `Bearer ${ana.token}` } })).status).toBe(401);
  });

  it('never writes events to disk', async () => {
    env = await bootServer();
    const ana = await deviceFor(env, ANA);
    await post(env.base, ana.token, [ev({ session: { id: 'only-in-memory-session', project: 'proyecto-secreto' } })]);
    const files = fs.readdirSync(env.dir).map((f) => fs.readFileSync(path.join(env!.dir, f)));
    for (const b of files) {
      expect(b.includes(Buffer.from('only-in-memory-session'))).toBe(false);
      expect(b.includes(Buffer.from('proyecto-secreto'))).toBe(false);
    }
  });
});
