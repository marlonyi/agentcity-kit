import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { parseEvent, type AgentEvent } from '@agent-city/spec';
import { resolveUpstream, startProxy, type RunningProxy } from '../src/index.js';

const closers: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const c of closers.splice(0)) await c();
});

type Seen = { url: string; headers: http.IncomingHttpHeaders; body: string };

function fakeUpstream(respond: (req: Seen, res: http.ServerResponse) => void): Promise<{ url: string; seen: Seen[] }> {
  const seen: Seen[] = [];
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const r = { url: req.url ?? '', headers: req.headers, body };
        seen.push(r);
        respond(r, res);
      });
    });
    closers.push(() => new Promise<void>((r) => { s.closeAllConnections(); s.close(() => r()); }));
    s.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, seen }));
  });
}

async function proxyWith(upstream: string, events: AgentEvent[]): Promise<RunningProxy> {
  const p = await startProxy({ port: 0, openaiBaseUrl: `${upstream}/v1`, anthropicBaseUrl: upstream, emit: (e) => events.push(...e) });
  closers.push(() => p.close());
  return p;
}

const waitFor = async (cond: () => boolean) => {
  for (let i = 0; i < 100 && !cond(); i++) await new Promise((r) => setTimeout(r, 10));
};

const SECRET = 'sk-proj-abcdefghijklmnopqrstuvwxyz0123456789';

describe('agentcity-proxy', () => {
  it('forwards OpenAI chat completions and emits llm.call + tool steps', async () => {
    const up = await fakeUpstream((_r, res) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({
        model: 'gpt-4o',
        choices: [{ message: { role: 'assistant', tool_calls: [{ id: '1', type: 'function', function: { name: 'read_file', arguments: '{}' } }] } }],
        usage: { prompt_tokens: 1000, completion_tokens: 500 },
      }));
    });
    const events: AgentEvent[] = [];
    const p = await proxyWith(up.url, events);
    const r = await fetch(`${p.url}/v1/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${SECRET}`, 'content-type': 'application/json', 'x-agentcity-session': 's1' },
      body: JSON.stringify({ model: 'gpt-4o', messages: [{ role: 'user', content: `secret ${SECRET}` }] }),
    });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { model: string }).model).toBe('gpt-4o');
    expect(up.seen[0]?.url).toBe('/v1/chat/completions');
    expect(up.seen[0]?.headers.authorization).toBe(`Bearer ${SECRET}`);
    expect(up.seen[0]?.headers['x-agentcity-session']).toBeUndefined();

    await waitFor(() => events.length >= 3);
    expect(events.map((e) => [e.kind, e.step?.action])).toEqual([
      ['step.start', 'llm.call'], ['step.end', 'llm.call'], ['step.end', 'read_file'],
    ]);
    const end = events[1]!;
    expect(end.session.id).toBe('s1');
    expect(end.step).toMatchObject({ category: 'communicate', status: 'ok' });
    expect(end.step?.costUsd).toBeCloseTo(0.0075);
    expect(events[2]?.step?.category).toBe('read');
    for (const e of events) expect(parseEvent(e).ok).toBe(true);
    expect(JSON.stringify(events)).not.toContain(SECRET.slice(8));
  });

  it('passes Anthropic SSE streaming through and extracts usage + tool_use', async () => {
    const sse = [
      { type: 'message_start', message: { model: 'claude-sonnet-4', usage: { input_tokens: 100 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', name: 'Bash', id: 't' } },
      { type: 'message_delta', usage: { output_tokens: 20 } },
      { type: 'message_stop' },
    ].map((d) => `event: ${d.type}\ndata: ${JSON.stringify(d)}\n\n`);
    const up = await fakeUpstream(async (_r, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const chunk of sse) {
        res.write(chunk);
        await new Promise((r) => setTimeout(r, 5));
      }
      res.end();
    });
    const events: AgentEvent[] = [];
    const p = await proxyWith(up.url, events);
    const r = await fetch(`${p.url}/v1/messages`, {
      method: 'POST',
      headers: { 'x-api-key': 'k', 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'claude-sonnet-4', stream: true, messages: [] }),
    });
    expect(r.headers.get('content-type')).toContain('text/event-stream');
    expect(await r.text()).toBe(sse.join(''));
    expect(up.seen[0]?.url).toBe('/v1/messages');
    await waitFor(() => events.length >= 3);
    expect(events[1]?.step?.summary).toContain('in 100');
    expect(events[1]?.step?.summary).toContain('out 20');
    expect(events[2]?.step).toMatchObject({ action: 'Bash', category: 'execute' });
  });

  it('handles OpenAI responses API streaming', async () => {
    const up = await fakeUpstream((_r, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ type: 'response.output_text.delta', delta: 'hi' })}\n\n`);
      res.end(`data: ${JSON.stringify({ type: 'response.completed', response: { output: [{ type: 'function_call', name: 'search_web' }], usage: { input_tokens: 5, output_tokens: 6 } } })}\n\n`);
    });
    const events: AgentEvent[] = [];
    const p = await proxyWith(up.url, events);
    await (await fetch(`${p.url}/v1/responses`, { method: 'POST', body: JSON.stringify({ model: 'gpt-5', stream: true }) })).text();
    await waitFor(() => events.length >= 3);
    expect(events[2]?.step).toMatchObject({ action: 'search_web', category: 'search' });
  });

  it('keeps working when the engine is down', async () => {
    const up = await fakeUpstream((_r, res) => res.end('{"ok":true}'));
    const p = await startProxy({ port: 0, openaiBaseUrl: up.url, engine: 'http://127.0.0.1:1' });
    closers.push(() => p.close());
    const r = await fetch(`${p.url}/v1/chat/completions`, { method: 'POST', body: '{"model":"x"}' });
    expect(await r.text()).toBe('{"ok":true}');
  });

  it('posts events to a fake engine', async () => {
    const received: unknown[] = [];
    const engine = await fakeUpstream((r, res) => {
      received.push(...(JSON.parse(r.body) as unknown[]));
      res.end('{"accepted":1,"rejected":0}');
    });
    const up = await fakeUpstream((_r, res) => res.end('{}'));
    const p = await startProxy({ port: 0, openaiBaseUrl: up.url, engine: engine.url });
    closers.push(() => p.close());
    await (await fetch(`${p.url}/v1/chat/completions`, { method: 'POST', body: '{"model":"gpt-4o"}' })).text();
    await waitFor(() => received.length >= 2);
    expect(engine.seen.every((s) => s.url === '/events')).toBe(true);
    expect(received).toHaveLength(2);
  });

  it('returns 502 when upstream is unreachable', async () => {
    const events: AgentEvent[] = [];
    const p = await startProxy({ port: 0, openaiBaseUrl: 'http://127.0.0.1:1', emit: (e) => events.push(...e) });
    closers.push(() => p.close());
    const r = await fetch(`${p.url}/v1/chat/completions`, { method: 'POST', body: '{}' });
    expect(r.status).toBe(502);
    expect(events.at(-1)?.step?.status).toBe('error');
  });

  it('resolves upstream paths', () => {
    expect(resolveUpstream('https://api.openai.com/v1', '/v1/responses')).toBe('https://api.openai.com/v1/responses');
    expect(resolveUpstream('https://api.anthropic.com/', '/v1/messages')).toBe('https://api.anthropic.com/v1/messages');
  });
});
