import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer } from 'ws';
import type { ServerMessage } from '@agent-city/spec';
import { EngineClient, parseServerMessage } from '../src/engineClient.js';
import { approval, session } from './fixtures.js';

type Req = { method: string; url: string; body: string };

describe('EngineClient against a fake engine', () => {
  let server: Server;
  let wss: WebSocketServer;
  let port: number;
  const reqs: Req[] = [];
  let client: EngineClient;

  beforeEach(async () => {
    reqs.length = 0;
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        reqs.push({ method: req.method ?? '', url: req.url ?? '', body });
        res.setHeader('content-type', 'application/json');
        if (req.url === '/sessions') return res.end(JSON.stringify([session]));
        if (req.url?.startsWith('/lessons')) return res.end(JSON.stringify([]));
        if (req.url === '/hooks/pre-tool') return res.end(JSON.stringify({ decision: 'deny', reason: 'policy' }));
        if (req.url === '/missing') { res.statusCode = 404; return res.end('{}'); }
        res.end(JSON.stringify({ ok: true }));
      });
    });
    wss = new WebSocketServer({ server, path: '/ws' });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as AddressInfo).port;
    client = new EngineClient({ port, reconnectMs: 50 });
  });

  afterEach(async () => {
    client.stop();
    for (const c of wss.clients) c.terminate();
    wss.close();
    await new Promise((r) => server.close(r));
  });

  it('receives server messages over /ws and reports status', async () => {
    const got: ServerMessage[] = [];
    const statuses: boolean[] = [];
    client.onMessage((m) => got.push(m));
    client.onStatus((c) => statuses.push(c));
    wss.on('connection', (ws) => {
      ws.send('not json');
      ws.send(JSON.stringify({ type: 'approval.pending', approval }));
    });
    client.start();
    await waitFor(() => got.length === 1);
    expect(got[0]).toEqual({ type: 'approval.pending', approval });
    expect(statuses).toEqual([true]);
  });

  it('reconnects after the engine drops the socket', async () => {
    let connections = 0;
    wss.on('connection', (ws) => {
      connections++;
      if (connections === 1) ws.close();
    });
    client.start();
    await waitFor(() => connections >= 2 && client.isConnected);
  });

  it('sends decisions and control commands with the protocol shape', async () => {
    await client.decide('r/1', { decision: 'allow', by: 'vscode' });
    await client.control('s1', { type: 'pause' });
    expect(reqs).toEqual([
      { method: 'POST', url: '/approvals/r%2F1', body: '{"decision":"allow","by":"vscode"}' },
      { method: 'POST', url: '/sessions/s1/control', body: '{"type":"pause"}' },
    ]);
    expect(await client.sessions()).toEqual([session]);
    await client.lessons('flaky test', 'repo');
    expect(reqs.at(-1)?.url).toBe('/lessons?q=flaky+test&project=repo');
    expect(await client.preTool(approval.event)).toEqual({ decision: 'deny', reason: 'policy' });
    expect(JSON.parse(reqs.at(-1)!.body)).not.toHaveProperty('requireHuman');
    await client.preTool(approval.event, undefined, undefined, true);
    expect(JSON.parse(reqs.at(-1)!.body)).toMatchObject({ requireHuman: true });
  });

  it('fails fast when the engine is down', async () => {
    const down = new EngineClient({ port: 1, timeoutMs: 200 });
    const t0 = Date.now();
    await expect(down.sessions()).rejects.toThrow();
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it('parseServerMessage ignores unknown frames', () => {
    expect(parseServerMessage('{"type":"nope"}')).toBeUndefined();
    expect(parseServerMessage('[')).toBeUndefined();
    expect(parseServerMessage('{"type":"approval.resolved","requestId":"r1","decision":"allow"}')?.type).toBe('approval.resolved');
  });
});

async function waitFor(cond: () => boolean, ms = 3000): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 10));
  }
}
