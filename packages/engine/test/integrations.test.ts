import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createEvent, type AgentEvent } from '@agent-city/spec';
import { sessionCardMarkdown, startEngine, validateTarget, type EngineHandle } from '../src/index.js';

type Hit = { method: string; url: string; headers: http.IncomingHttpHeaders; body: string };
type Fake = { url: string; hits: Hit[]; close(): Promise<void> };

/** Fake HTTP server. `hang` never answers (simulates a stuck webhook). */
async function fake(status = 200, reply: unknown = { ok: true }, hang = false): Promise<Fake> {
  const hits: Hit[] = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => (body += c.toString('utf8')));
    req.on('end', () => {
      hits.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers, body });
      if (hang) return;
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(reply));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const a = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${a.port}`,
    hits,
    close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }),
  };
}

const TOKEN = 'ghp_' + 'A'.repeat(36);
const SECRET = 'sk-ant-' + 'b'.repeat(30);
const SLACK_URL = 'https://hooks.slack.com/services/T000/B000/SECRETPART123';

let home: string;
let engine: EngineHandle;
let base: string;
let fakes: Fake[] = [];
let calls: string[] = [];

/** Fetch that records every outgoing URL and redirects hooks.slack.com to a fake. */
const routedFetch = (slack?: Fake): typeof fetch => (async (input: any, init?: any) => {
  const u = String(input);
  calls.push(u);
  return fetch(slack && u.startsWith('https://hooks.slack.com') ? slack.url + new URL(u).pathname : u, init);
}) as typeof fetch;

async function boot(o: { slack?: Fake; github?: Fake; approvalTimeoutMs?: number } = {}): Promise<void> {
  engine = await startEngine({
    port: 0, home, forceMemoryStore: true, approvalTimeoutMs: o.approvalTimeoutMs,
    integrations: { fetch: routedFetch(o.slack), githubApi: o.github?.url, githubToken: async () => TOKEN, userHome: 'C:/Users/alice' },
  });
  base = `http://127.0.0.1:${engine.port}`;
}

const req = async (p: string, body?: unknown, method = 'POST'): Promise<{ status: number; json: any; text: string }> => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await r.text();
  return { status: r.status, json: JSON.parse(text), text };
};

const ev = (over: Partial<AgentEvent> = {}): AgentEvent =>
  createEvent({ source: { tool: 'claude-code' }, session: { id: 's1', cwd: 'C:/Users/alice/proj' }, agent: { id: 'main' }, kind: 'step.end', ...over });

const seed = async (): Promise<void> => {
  const r = await req('/events', [
    ev({ kind: 'session.start' }),
    ev({ step: { action: 'Edit', category: 'write', target: 'C:/Users/alice/proj/src/a.ts', status: 'ok', costUsd: 0.01 } }),
    ev({ step: { action: 'Bash', category: 'execute', target: `echo ${SECRET}`, status: 'error' } }),
    ev({ step: { action: 'Write', category: 'write', target: 'C:/Users/alice/other/b.ts', status: 'ok' } }),
    ev({ kind: 'approval.result', approval: { requestId: 'r1', decision: 'allow', by: 'user' } }),
    ev({ kind: 'approval.result', approval: { requestId: 'r2', decision: 'deny', by: 'policy' } }),
    ev({ kind: 'approval.result', approval: { requestId: 'r3', decision: 'deny', by: 'agentcity' } }),
    ev({ kind: 'lesson.recall', lesson: { id: 'l1', text: 'use pnpm' } }),
  ]);
  expect(r.json.accepted).toBe(8);
};

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-int-'));
  calls = [];
  fakes = [];
});
afterEach(async () => {
  await engine?.close();
  for (const f of fakes) await f.close();
  fs.rmSync(home, { recursive: true, force: true });
});

describe('config', () => {
  it('everything is disabled by default and nothing is sent', async () => {
    await boot();
    const list = await req('/integrations', undefined, 'GET');
    expect(list.json).toEqual([
      { id: 'github', enabled: false, configured: false },
      { id: 'slack', enabled: false, configured: false },
      { id: 'otel', enabled: false, configured: false },
    ]);
    await seed();
    expect((await req('/sessions/s1/share/github', { pr: 1 })).status).toBe(404);
    expect((await req('/sessions/s1/export/otel', {})).status).toBe(404);
    expect(calls).toEqual([]);
  });

  it('validates targets', () => {
    expect(validateTarget('github', 'owner/repo')).toBeNull();
    expect(validateTarget('github', 'https://github.com/owner/repo')).not.toBeNull();
    expect(validateTarget('slack', SLACK_URL)).toBeNull();
    expect(validateTarget('slack', 'http://hooks.slack.com/services/x')).not.toBeNull();
    expect(validateTarget('slack', 'https://evil.example/hooks.slack.com/x')).not.toBeNull();
    expect(validateTarget('otel', 'http://localhost:4318/v1/traces')).toBeNull();
    expect(validateTarget('otel', 'ftp://x')).not.toBeNull();
  });

  it('PUT validates, persists to config.json without losing other keys, and masks slack in GET', async () => {
    fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({ policies: [] }));
    await boot();
    expect((await req('/integrations/github', { enabled: true, target: 'not a repo' }, 'PUT')).status).toBe(400);
    expect((await req('/integrations/otel', { enabled: true }, 'PUT')).status).toBe(400);
    expect((await req('/integrations/nope', { enabled: true }, 'PUT')).status).toBe(404);
    const s = await req('/integrations/slack', { enabled: true, target: SLACK_URL }, 'PUT');
    expect(s.status).toBe(200);
    expect(s.text).not.toContain('SECRETPART123');
    const list = await req('/integrations', undefined, 'GET');
    expect(list.text).not.toContain('SECRETPART123');
    expect(list.json[1]).toMatchObject({ id: 'slack', enabled: true, configured: true, target: 'https://hooks.slack.com/services/***' });
    const cfg = JSON.parse(fs.readFileSync(path.join(home, 'config.json'), 'utf8'));
    expect(cfg.policies).toEqual([]);
    expect(cfg.integrations.slack).toEqual({ enabled: true, target: SLACK_URL });
  });
});

describe('github', () => {
  it('posts a redacted session card and never exposes the token', async () => {
    const gh = await fake(201, { id: 1, html_url: 'https://github.com/o/r/pull/7#issuecomment-1' });
    fakes.push(gh);
    await boot({ github: gh });
    await seed();
    expect((await req('/integrations/github', { enabled: true, target: 'o/r' }, 'PUT')).status).toBe(200);
    expect((await req('/sessions/s1/share/github', { pr: 'x' })).status).toBe(400);
    const r = await req('/sessions/s1/share/github', { pr: 7 });
    expect(r.status).toBe(200);
    expect(r.json.url).toContain('issuecomment');
    expect(r.text).not.toContain(TOKEN);
    expect(gh.hits).toHaveLength(1);
    const hit = gh.hits[0]!;
    expect(hit.method).toBe('POST');
    expect(hit.url).toBe('/repos/o/r/issues/7/comments');
    expect(hit.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(hit.headers['x-github-api-version']).toBeTruthy();
    const body = JSON.parse(hit.body).body as string;
    expect(body).not.toContain(SECRET);
    expect(body).not.toContain('alice');
    expect(body).toContain('`src/a.ts`');
    expect(body).toContain('`~/other/b.ts`');
    expect(body).toContain('1 allow / 0 deny');
    expect(body).toMatch(/Built with AgentCity: 1 lessons applied, 1 human approvals$/);
    expect(JSON.stringify(await req('/integrations', undefined, 'GET'))).not.toContain(TOKEN);
  });

  it('reports API errors without leaking the token', async () => {
    const gh = await fake(403, { message: 'Bad credentials' });
    fakes.push(gh);
    await boot({ github: gh });
    await seed();
    await req('/integrations/github', { enabled: true, target: 'o/r' }, 'PUT');
    const r = await req('/sessions/s1/share/github', { pr: 7 });
    expect(r.status).toBe(502);
    expect(r.text).not.toContain(TOKEN);
    const list = await req('/integrations', undefined, 'GET');
    expect(list.json[0].lastError).toContain('403');
    expect(list.text).not.toContain(TOKEN);
  });

  it('card markdown redacts secrets even in raw input', () => {
    const md = sessionCardMarkdown('s', [ev({ step: { action: 'Write', category: 'write', target: `/tmp/${TOKEN}.txt` } })], '/home/bob');
    expect(md).not.toContain(TOKEN);
  });
});

describe('slack', () => {
  it('notifies pending approvals with redacted target and local link only', async () => {
    const slack = await fake(200, 'ok');
    fakes.push(slack);
    await boot({ slack, approvalTimeoutMs: 300 });
    await req('/integrations/slack', { enabled: true, target: SLACK_URL }, 'PUT');
    const r = await req('/hooks/pre-tool', { event: ev({ kind: 'step.start', step: { action: 'Bash', category: 'execute', target: `rm -rf build --token ${SECRET}` } }) });
    expect(r.json.decision).toBe('deny');
    for (let i = 0; i < 50 && slack.hits.length === 0; i++) await new Promise((x) => setTimeout(x, 20));
    expect(slack.hits).toHaveLength(1);
    const text = JSON.parse(slack.hits[0]!.body).text as string;
    expect(text).toContain('Bash');
    expect(text).toContain(`http://127.0.0.1:${engine.port}/`);
    expect(text).not.toContain(SECRET);
  });

  it('a hanging webhook never blocks pre-tool', async () => {
    const slack = await fake(200, 'ok', true);
    fakes.push(slack);
    await boot({ slack, approvalTimeoutMs: 60_000 });
    await req('/integrations/slack', { enabled: true, target: SLACK_URL }, 'PUT');
    const pending = req('/hooks/pre-tool', { event: ev({ kind: 'step.start', step: { action: 'Bash', category: 'execute', target: 'rm -rf x' } }) });
    let approvals: any[] = [];
    for (let i = 0; i < 50 && !approvals.length; i++) {
      approvals = (await req('/approvals', undefined, 'GET')).json;
      if (!approvals.length) await new Promise((x) => setTimeout(x, 20));
    }
    const t0 = Date.now();
    await req(`/approvals/${approvals[0].requestId}`, { decision: 'allow', by: 'user' });
    const r = await pending;
    expect(r.json.decision).toBe('allow');
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});

describe('otel', () => {
  it('exports only on explicit request to the given endpoint', async () => {
    const otlp = await fake(200, {});
    fakes.push(otlp);
    await boot();
    await seed();
    expect(calls).toEqual([]);
    expect((await req('/sessions/s1/export/otel', { endpoint: 'file:///x' })).status).toBe(400);
    const r = await req('/sessions/s1/export/otel', { endpoint: `${otlp.url}/v1/traces` });
    expect(r.status).toBe(200);
    expect(r.json.spans).toBeGreaterThan(0);
    expect(otlp.hits).toHaveLength(1);
    expect(otlp.hits[0]!.url).toBe('/v1/traces');
    expect(otlp.hits[0]!.body).not.toContain(SECRET);
  });

  it('uses the configured endpoint when enabled', async () => {
    const otlp = await fake(200, {});
    fakes.push(otlp);
    await boot();
    await seed();
    await req('/integrations/otel', { enabled: true, target: `${otlp.url}/v1/traces` }, 'PUT');
    expect((await req('/sessions/s1/export/otel', {})).status).toBe(200);
    expect(otlp.hits).toHaveLength(1);
  });
});
