import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { runHook } from '../src/index.js';

// The engine is up in these tests; give slow CI runners room to connect (the 40 ms default is for real hooks).
const SLOW_CI_MS = 2000;

const servers: http.Server[] = [];
afterEach(() => servers.splice(0).forEach((s) => s.close()));

function fakeEngine(handler: (url: string, body: unknown) => unknown): Promise<string> {
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      let data = '';
      req.on('data', (c) => (data += c));
      req.on('end', () => {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(handler(req.url ?? '', JSON.parse(data))));
      });
    });
    servers.push(s);
    s.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(s.address() as AddressInfo).port}`));
  });
}

async function deadPort(): Promise<string> {
  const s = http.createServer();
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  const port = (s.address() as AddressInfo).port;
  await new Promise((r) => s.close(r));
  return `http://127.0.0.1:${port}`;
}

const input = JSON.stringify({ conversation_id: 'c1', command: 'rm -rf /', cwd: '/tmp' });

describe('runHook', () => {
  it('allows within 50 ms when the engine is down', async () => {
    const engine = await deadPort();
    for (const ev of ['beforeShellExecution', 'afterFileEdit', 'beforeSubmitPrompt']) {
      await runHook(ev, input, { engine }); // warm-up
      let best = Infinity;
      let out: unknown;
      for (let i = 0; i < 3; i++) {
        const t = performance.now();
        out = await runHook(ev, input, { engine });
        best = Math.min(best, performance.now() - t);
      }
      expect(best).toBeLessThan(50);
      if (ev === 'beforeShellExecution') expect(out).toEqual({ permission: 'allow' });
      if (ev === 'afterFileEdit') expect(out).toBeNull();
      if (ev === 'beforeSubmitPrompt') expect(out).toEqual({ continue: true });
    }
  });

  it('allows on garbage input', async () => {
    expect(await runHook('beforeReadFile', '{not json', { engine: await deadPort() })).toEqual({ permission: 'allow' });
  });

  it('denies when the engine denies', async () => {
    const seen: string[] = [];
    const engine = await fakeEngine((url) => {
      seen.push(url);
      return { decision: 'deny', reason: 'dangerous command' };
    });
    const out = await runHook('beforeShellExecution', input, { engine, connectTimeoutMs: SLOW_CI_MS });
    expect(out).toMatchObject({ permission: 'deny', user_message: 'AgentCity: dangerous command' });
    expect(seen).toEqual(['/hooks/pre-tool']);
  });

  it('posts non-blocking events to /events', async () => {
    const bodies: unknown[] = [];
    const engine = await fakeEngine((url, body) => {
      bodies.push([url, body]);
      return { accepted: 1, rejected: 0 };
    });
    expect(await runHook('afterShellExecution', input, { engine, connectTimeoutMs: SLOW_CI_MS })).toBeNull();
    expect(bodies[0]).toMatchObject(['/events', [{ kind: 'step.end', source: { tool: 'cursor' } }]]);
  });
});
