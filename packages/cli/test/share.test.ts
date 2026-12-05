import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createEvent } from '@agent-city/spec';
import { startEngine } from '@agent-city/engine';
import { createContext, run } from '../src/index.js';

const TOKEN = 'ghp_' + 'Z'.repeat(36);
const cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const c of cleanup.splice(0).reverse()) await c();
});

async function setup(): Promise<{ out: string[]; ctx: ReturnType<typeof createContext>; hits: { url: string; body: string; auth?: string }[]; port: number }> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-share-'));
  const hits: { url: string; body: string; auth?: string }[] = [];
  const fake = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => (body += c.toString()));
    req.on('end', () => {
      hits.push({ url: req.url ?? '', body, auth: req.headers.authorization });
      res.writeHead(201, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ html_url: 'https://github.com/o/r/pull/3#issuecomment-9' }));
    });
  });
  await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
  const fakeUrl = `http://127.0.0.1:${(fake.address() as { port: number }).port}`;
  const engine = await startEngine({
    port: 0, home: path.join(root, '.agentcity'), forceMemoryStore: true,
    integrations: { githubApi: fakeUrl, githubToken: async () => TOKEN },
  });
  cleanup.push(() => fs.rmSync(root, { recursive: true, force: true }));
  cleanup.push(() => new Promise<void>((r) => { fake.closeAllConnections(); fake.close(() => r()); }));
  cleanup.push(() => engine.close());
  const out: string[] = [];
  const ctx = createContext({ userHome: root, port: engine.port, log: (s) => out.push(s), error: (s) => out.push('ERR ' + s) }, { LANG: 'en_US.UTF-8' });
  await fetch(`http://127.0.0.1:${engine.port}/events`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(createEvent({ source: { tool: 'claude-code' }, session: { id: 's1' }, agent: { id: 'a' }, kind: 'step.end', step: { action: 'Read', category: 'read' } })),
  });
  return { out, ctx, hits, port: engine.port };
}

describe('integrations / share / export', () => {
  it('lists all off, refuses share while disabled, discloses data on enable, then shares', async () => {
    const { out, ctx, hits } = await setup();
    expect(await run(['integrations', 'list'], ctx)).toBe(0);
    expect(out.join('\n')).toMatch(/github\s+off/);
    expect(await run(['share', 'github', 's1', '--pr', '3'], ctx)).toBe(1);
    expect(hits).toHaveLength(0);
    expect(await run(['integrations', 'enable', 'github', '--target', 'bad'], ctx)).toBe(1);
    expect(await run(['integrations', 'enable', 'github', '--target', 'o/r'], ctx)).toBe(0);
    expect(out.join('\n')).toContain('leave your PC');
    expect(await run(['share', 'github', 's1', '--pr', '3'], ctx)).toBe(0);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.url).toBe('/repos/o/r/issues/3/comments');
    expect(out.join('\n')).toContain('issuecomment-9');
    expect(out.join('\n')).not.toContain(TOKEN);
    expect(await run(['integrations', 'disable', 'github'], ctx)).toBe(0);
    expect(await run(['share', 'github', 's1', '--pr', '3'], ctx)).toBe(1);
    expect(hits).toHaveLength(1);
  });

  it('export otel with explicit endpoint', async () => {
    const { out, ctx, hits } = await setup();
    const gh = hits;
    const endpointHost = (await new Promise<string>((resolve) => {
      const s = http.createServer((req, res) => {
        req.resume();
        req.on('end', () => { gh.push({ url: req.url ?? '', body: '' }); res.writeHead(200); res.end('{}'); });
      });
      s.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(s.address() as { port: number }).port}`));
      cleanup.push(() => new Promise<void>((r) => { s.closeAllConnections(); s.close(() => r()); }));
    }));
    expect(await run(['export', 'otel', 's1'], ctx)).toBe(1);
    expect(await run(['export', 'otel', 's1', '--endpoint', `${endpointHost}/v1/traces`], ctx)).toBe(0);
    expect(out.join('\n')).toMatch(/Exported \d+ spans/);
    expect(gh.some((h) => h.url === '/v1/traces')).toBe(true);
  });
});
