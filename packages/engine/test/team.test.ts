import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createEvent, type AgentEvent, type ServerMessage, type SessionSummary } from '@agent-city/spec';
import { createSseParser, fromPeerEvent, parseInvite, startEngine, toTeamEvent, type EngineHandle } from '../src/index.js';

const engines: EngineHandle[] = [];
const homes: string[] = [];
afterEach(async () => {
  for (const e of engines.splice(0)) await e.close();
  for (const h of homes.splice(0)) fs.rmSync(h, { recursive: true, force: true });
});

const TOKEN_A = 'ana-token-0123456789abcdefghijklmnopqrstu';
const TOKEN_B = 'beto-token-0123456789abcdefghijklmnopqrst';

async function boot(team: Parameters<typeof startEngine>[0]['team']): Promise<{ e: EngineHandle; base: string }> {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-team-'));
  homes.push(home);
  const e = await startEngine({ port: 0, home, forceMemoryStore: true, ...(team ? { team } : {}) });
  engines.push(e);
  return { e, base: `http://127.0.0.1:${e.port}` };
}

const ev = (over: Partial<AgentEvent> = {}): AgentEvent => createEvent({
  source: { tool: 'claude-code' }, session: { id: 's1', project: 'shop-api', cwd: '/home/ana/secret-project' },
  agent: { id: 'main', role: 'coder' }, kind: 'step.start',
  step: { action: 'Bash', category: 'execute', target: 'curl -H "Authorization: Bearer sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789" api', summary: 'deploys prod' },
  ...over,
});
const post = (base: string, p: string, body: unknown): Promise<Response> =>
  fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

async function until<T>(fn: () => Promise<T | undefined>, ms = 5000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v !== undefined) return v;
    if (Date.now() > end) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 25));
  }
}
const peerSession = (base: string, handle: string) => until(async () => {
  const list = (await (await fetch(`${base}/sessions`)).json()) as SessionSummary[];
  return list.find((s) => s.peer === handle);
});

describe('team city', () => {
  it('is off unless asked for', async () => {
    const { e, base } = await boot(undefined);
    expect(e.team).toBeUndefined();
    expect(await (await fetch(`${base}/team`)).json()).toEqual({ sharing: null, peers: [] });
  });

  it("shows a teammate's session live, reduced, and never stores it", async () => {
    const ana = await boot({ share: { host: '127.0.0.1', token: TOKEN_A, handle: 'ana' } });
    expect(ana.e.team!.urls[0]).toMatch(new RegExp(`/#t=${TOKEN_A}&h=ana$`));
    const beto = await boot({ peers: [{ handle: 'ana', url: `http://127.0.0.1:${ana.e.team!.port}`, token: TOKEN_A }] });

    // Beto's UI receives Ana's events through the normal WebSocket
    const ws = new WebSocket(`ws://127.0.0.1:${beto.e.port}/ws`);
    const got: AgentEvent[] = [];
    ws.on('message', (d) => { const m = JSON.parse(String(d)) as ServerMessage; if (m.type === 'event') got.push(m.event); });
    await new Promise((r) => ws.once('open', r));
    await until(async () => (((await (await fetch(`${beto.base}/team`)).json()) as { peers: { state: string }[] }).peers[0]?.state === 'live' ? true : undefined));

    expect((await post(ana.base, '/events', ev())).status).toBe(200);
    const s = await peerSession(beto.base, 'ana');
    expect(s).toMatchObject({ id: 'peer:ana:s1', project: 'shop-api', tool: 'claude-code', peer: 'ana' });
    expect(s.cwd).toBeUndefined();

    const remote = await until(async () => got.find((x) => x.peer?.handle === 'ana'));
    ws.close();
    const text = JSON.stringify(remote);
    expect(text).not.toContain('curl');
    expect(text).not.toContain('sk-ant');
    expect(text).not.toContain('secret-project');
    expect(text).not.toContain('deploys prod');
    expect(remote.step).toEqual({ action: 'Bash', category: 'execute' });
    expect(remote.agent).toEqual({ id: 'peer:ana:main', role: 'coder' });

    // never stored, never audited
    expect(await (await fetch(`${beto.base}/sessions/${encodeURIComponent('peer:ana:s1')}/events`)).json()).toEqual([]);
    const audit = await (await fetch(`${beto.base}/audit?format=jsonl`)).text();
    expect(audit).not.toContain('peer:ana');
  });

  it('a teammate joining late gets the recent snapshot', async () => {
    const ana = await boot({ share: { host: '127.0.0.1', token: TOKEN_A, handle: 'ana' } });
    await post(ana.base, '/events', ev({ session: { id: 'early', project: 'web' } }));
    const beto = await boot({ peers: [{ handle: 'ana', url: `http://127.0.0.1:${ana.e.team!.port}`, token: TOKEN_A }] });
    expect(await peerSession(beto.base, 'ana')).toMatchObject({ id: 'peer:ana:early', project: 'web' });
  });

  it('never re-shares what came from someone else', async () => {
    const ana = await boot({ share: { host: '127.0.0.1', token: TOKEN_A, handle: 'ana' } });
    const beto = await boot({
      share: { host: '127.0.0.1', token: TOKEN_B, handle: 'beto' },
      peers: [{ handle: 'ana', url: `http://127.0.0.1:${ana.e.team!.port}`, token: TOKEN_A }],
    });
    const carla = await boot({ peers: [{ handle: 'beto', url: `http://127.0.0.1:${beto.e.team!.port}`, token: TOKEN_B }] });
    await post(ana.base, '/events', ev());
    await peerSession(beto.base, 'ana');
    await post(beto.base, '/events', ev({ session: { id: 'b1', project: 'beto-proj' } }));
    await peerSession(carla.base, 'beto');
    const all = (await (await fetch(`${carla.base}/sessions`)).json()) as SessionSummary[];
    expect(all.map((x) => x.id)).toEqual(['peer:beto:b1']);
  });

  it('reports a rejected token instead of retrying fast', async () => {
    const ana = await boot({ share: { host: '127.0.0.1', token: TOKEN_A, handle: 'ana' } });
    const beto = await boot({ peers: [{ handle: 'ana', url: `http://127.0.0.1:${ana.e.team!.port}`, token: TOKEN_B }] });
    const st = await until(async () => {
      const t = (await (await fetch(`${beto.base}/team`)).json()) as { peers: { state: string }[] };
      return t.peers[0]?.state === 'unauthorized' ? t.peers[0] : undefined;
    });
    expect(st.state).toBe('unauthorized');
  });

  it('local events can never pose as a teammate', async () => {
    const { base } = await boot(undefined);
    // a local adapter cannot use the peer: namespace...
    expect(await (await post(base, '/events', ev({ session: { id: 'peer:ana:s1' } }))).json()).toEqual({ accepted: 0, rejected: 1 });
    expect(await (await post(base, '/events', ev({ agent: { id: 'peer:ana:main' } }))).json()).toEqual({ accepted: 0, rejected: 1 });
    // ...and a forged `peer` field is dropped: the session stays local and controllable
    expect((await post(base, '/events', { ...ev(), peer: { handle: 'ana' } })).status).toBe(200);
    const [s] = (await (await fetch(`${base}/sessions`)).json()) as SessionSummary[];
    expect(s).toMatchObject({ id: 's1' });
    expect(s!.peer).toBeUndefined();
    const stored = (await (await fetch(`${base}/sessions/s1/events`)).json()) as AgentEvent[];
    expect(stored[0]!.peer).toBeUndefined();
  });

  it('drops a flood from a teammate (rate limit per peer)', async () => {
    const http = await import('node:http');
    const flood = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (let i = 0; i < 120; i++) res.write(`data: ${JSON.stringify(ev({ session: { id: `f${i}` } }))}\n\n`);
    });
    await new Promise<void>((r) => flood.listen(0, '127.0.0.1', () => r()));
    try {
      const port = (flood.address() as { port: number }).port;
      const beto = await boot({ peers: [{ handle: 'mallory', url: `http://127.0.0.1:${port}`, token: TOKEN_A }] });
      await peerSession(beto.base, 'mallory');
      await new Promise((r) => setTimeout(r, 300));
      const list = (await (await fetch(`${beto.base}/sessions`)).json()) as SessionSummary[];
      expect(list.filter((x) => x.peer === 'mallory').length).toBe(50);
    } finally {
      flood.closeAllConnections();
      await new Promise((r) => flood.close(r));
    }
  });

  it('the share listener exposes nothing but the stream', async () => {
    const ana = await boot({ share: { host: '127.0.0.1', token: TOKEN_A, handle: 'ana' } });
    const t = `http://127.0.0.1:${ana.e.team!.port}`;
    const auth = { authorization: `Bearer ${TOKEN_A}` };
    for (const p of ['/', '/events', '/sessions', '/lessons', '/approvals', '/api/approvals']) {
      expect((await fetch(t + p, { headers: auth })).status).toBe(404);
    }
    expect((await fetch(`${t}/api/team/stream`)).status).toBe(401);
  });
});

describe('team helpers', () => {
  it('toTeamEvent keeps only the allowed fields', () => {
    const out = toTeamEvent(ev({ plan: { nodes: [] }, lesson: { id: 'l', text: 'secret lesson' } }));
    expect(Object.keys(out).sort()).toEqual(['agent', 'id', 'kind', 'session', 'source', 'step', 'ts', 'v']);
    expect(Object.keys(out.session).sort()).toEqual(['id', 'project']);
  });

  it('fromPeerEvent re-reduces whatever a peer sends and namespaces ids', () => {
    const e = fromPeerEvent(ev(), 'ana')!;
    expect(e.session.id).toBe('peer:ana:s1');
    expect(e.agent.id).toBe('peer:ana:main');
    expect(e.id.startsWith('peer:ana:')).toBe(true);
    expect(e.peer).toEqual({ handle: 'ana' });
    expect(JSON.stringify(e)).not.toContain('curl');
    expect(fromPeerEvent({ nope: true }, 'ana')).toBeNull();
  });

  it('parseInvite accepts only well-formed links', () => {
    expect(parseInvite(`http://192.168.1.5:4000/#t=${TOKEN_A}&h=ana`)).toEqual({ handle: 'ana', token: TOKEN_A, url: 'http://192.168.1.5:4000' });
    expect(parseInvite(`http://192.168.1.5:4000/#t=short&h=ana`)).toBeNull();
    expect(parseInvite(`http://192.168.1.5:4000/#t=${TOKEN_A}&h=<script>`)).toBeNull();
    expect(parseInvite(`file:///etc/passwd#t=${TOKEN_A}&h=ana`)).toBeNull();
    expect(parseInvite('not a url')).toBeNull();
  });

  it('fromPeerEvent keeps the team server and the LAN apart for the same handle', () => {
    const lan = fromPeerEvent(ev(), 'ana')!;
    const srv = fromPeerEvent(ev(), 'ana', 'server')!;
    expect(lan.session.id).toBe('peer:ana:s1');
    expect(srv.session.id).toBe('peer:srv:ana:s1');
    expect(srv.agent.id).toBe('peer:srv:ana:main');
    expect(srv.peer).toEqual({ handle: 'ana' });
  });

  it('fromPeerEvent uses the locally configured handle, never the one the peer claims', () => {
    const e = fromPeerEvent({ ...ev(), peer: { handle: 'mallory' } }, 'ana')!;
    expect(e.peer).toEqual({ handle: 'ana' });
    expect(e.session.id.startsWith('peer:ana:')).toBe(true);
  });

  it('createSseParser refuses an oversized message instead of buffering it', () => {
    const parse = createSseParser(() => undefined, 1024);
    expect(() => parse(`data: ${'x'.repeat(2000)}`)).toThrow(/too large/);
  });

  it('createSseParser handles split chunks, CRLF and ignores named events and comments', () => {
    const out: string[] = [];
    const parse = createSseParser((d) => out.push(d));
    parse('event: hello\ndata: {"h":1}\n\n: ping\n\nda');
    parse('ta: one\r\n\r\ndata: two\n');
    parse('\n');
    expect(out).toEqual(['one', 'two']);
  });
});
