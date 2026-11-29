import http from 'node:http';
import type { AddressInfo } from 'node:net';

export type Fake = {
  url: string;
  events: unknown[];
  lessons: unknown[];
  preTool: unknown[];
  decision: 'allow' | 'deny';
  /** 'cut' = accept the pre-tool request and destroy the socket without replying; 'garbage' = 200 with no decision. */
  preToolMode: 'ok' | 'cut' | 'garbage';
  close(): Promise<void>;
};

export async function startFakeEngine(): Promise<Fake> {
  const state = { events: [] as unknown[], lessons: [] as unknown[], preTool: [] as unknown[], decision: 'allow' as 'allow' | 'deny', preToolMode: 'ok' as 'ok' | 'cut' | 'garbage' };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const json = (o: unknown, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname === '/health') return json({ ok: true, name: 'agentcity-engine', version: '0', specVersion: '0.1', protocolVersion: '0.2' });
      if (url.pathname === '/events') {
        const b = JSON.parse(body);
        const arr = Array.isArray(b) ? b : [b];
        state.events.push(...arr);
        return json({ accepted: arr.length, rejected: 0 });
      }
      if (url.pathname === '/hooks/pre-tool') {
        state.preTool.push(JSON.parse(body));
        if (state.preToolMode === 'cut') return req.socket.destroy();
        if (state.preToolMode === 'garbage') return json({ status: 'pending' });
        return json({ decision: state.decision, reason: 'policy' });
      }
      if (url.pathname === '/lessons' && req.method === 'GET') {
        return json([{
          id: 'L1', text: `about ${url.searchParams.get('q')}`, project: url.searchParams.get('project') ?? undefined, tags: [],
          source: { tool: 'x' }, evidence: 'pnpm test ok', verified: true, score: 1, uses: 0, createdAt: '', updatedAt: '',
        }]);
      }
      if (url.pathname === '/lessons' && req.method === 'POST') {
        const b = JSON.parse(body);
        if (!b.verified) return json({ error: 'not verified' }, 400);
        const l = { id: 'L2', tags: [], score: 1, uses: 0, createdAt: '', updatedAt: '', ...b };
        state.lessons.push(l);
        return json(l);
      }
      json({ error: 'not found' }, 404);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  return Object.assign(state, {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }),
  });
}
