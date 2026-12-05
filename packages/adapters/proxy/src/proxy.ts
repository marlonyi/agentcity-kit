import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { categorize, createEvent, engineUrl, newId, redactSecrets, type AgentEvent } from '@agent-city/spec';
import { estimateCost, parseJsonResponse, parseSse, type Provider, type ResponseInfo } from './parse.js';

export const DEFAULT_PROXY_PORT = 4318;
const MAX_CAPTURE = 8 * 1024 * 1024;
const SESSION_HEADER = 'x-agentcity-session';
const HOP_BY_HOP = new Set([
  'host', 'connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer',
  'content-length', 'accept-encoding', SESSION_HEADER,
]);

export type ProxyOptions = {
  port?: number;
  host?: string;
  openaiBaseUrl?: string;
  anthropicBaseUrl?: string;
  /** Engine base URL; events are dropped silently if unreachable. */
  engine?: string;
  /** Overrides event delivery (tests). */
  emit?: (events: AgentEvent[]) => void;
};

export type RunningProxy = { port: number; url: string; sessionId: string; close: () => Promise<void> };

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

export function resolveUpstream(base: string, path: string): string {
  const b = base.replace(/\/+$/, '');
  return b.endsWith('/v1') && path.startsWith('/v1') ? b + path.slice(3) : b + path;
}

export function providerFor(path: string): Provider {
  return path.startsWith('/v1/messages') ? 'anthropic' : 'openai';
}

function engineEmitter(base: string): (events: AgentEvent[]) => void {
  return (events) => {
    fetch(new URL('/events', base), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(events),
      signal: AbortSignal.timeout(1000),
    }).then((r) => r.body?.cancel(), () => undefined);
  };
}

/** Starts the local LLM API proxy. Only metadata (never headers or full bodies) becomes events. */
export function startProxy(opts: ProxyOptions = {}): Promise<RunningProxy> {
  const host = opts.host ?? '127.0.0.1';
  const openai = opts.openaiBaseUrl ?? env('AGENTCITY_OPENAI_UPSTREAM') ?? env('OPENAI_BASE_URL') ?? 'https://api.openai.com';
  const anthropic = opts.anthropicBaseUrl ?? env('AGENTCITY_ANTHROPIC_UPSTREAM') ?? env('ANTHROPIC_BASE_URL') ?? 'https://api.anthropic.com';
  const emitRaw = opts.emit ?? engineEmitter(opts.engine ?? engineUrl());
  const emit = (events: AgentEvent[]): void => {
    try {
      emitRaw(events);
    } catch {
      /* never break the proxied call */
    }
  };
  const processSession = `proxy-${newId()}`;

  const server = http.createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'agentcity-proxy: upstream unreachable' } }));
    });
  });

  async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = req.url ?? '/';
    const path = url.split('?')[0] ?? '/';
    const provider = providerFor(path);
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);

    let model: string | undefined;
    let streamReq = false;
    try {
      const j = JSON.parse(body.toString('utf8')) as { model?: unknown; stream?: unknown };
      if (typeof j.model === 'string') model = j.model;
      streamReq = j.stream === true;
    } catch {
      /* not JSON */
    }
    const sessionHeader = req.headers[SESSION_HEADER];
    const sessionId = typeof sessionHeader === 'string' && sessionHeader ? sessionHeader : processSession;
    const isLlm = /^\/v1\/(chat\/completions|responses|messages)$/.test(path) && req.method === 'POST';
    const base = {
      source: { tool: 'proxy' },
      session: { id: sessionId },
      agent: { id: 'proxy', ...(model ? { model: redactSecrets(model) } : {}) },
    };
    const target = `${provider}:${path}`;
    if (isLlm) {
      emit([createEvent({ ...base, kind: 'step.start', step: { action: 'llm.call', category: 'communicate', target, summary: model ? `${model}${streamReq ? ' (stream)' : ''}` : undefined } })]);
    }

    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (v === undefined || HOP_BY_HOP.has(k.toLowerCase())) continue;
      headers.set(k, Array.isArray(v) ? v.join(', ') : v);
    }
    headers.set('accept-encoding', 'identity');
    const started = performance.now();
    let upstream: Response;
    try {
      upstream = await fetch(resolveUpstream(provider === 'anthropic' ? anthropic : openai, url), {
        method: req.method,
        headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
      });
    } catch (e) {
      if (isLlm) {
        emit([createEvent({ ...base, kind: 'step.end', step: { action: 'llm.call', category: 'communicate', target, status: 'error', durationMs: Math.round(performance.now() - started), summary: 'upstream unreachable' } })]);
      }
      throw e;
    }

    const outHeaders: Record<string, string> = {};
    upstream.headers.forEach((v, k) => {
      if (!HOP_BY_HOP.has(k) && k !== 'content-encoding') outHeaders[k] = v;
    });
    res.writeHead(upstream.status, outHeaders);
    res.flushHeaders();

    const captured: Buffer[] = [];
    let capturedBytes = 0;
    if (upstream.body) {
      const reader = upstream.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const buf = Buffer.from(value);
        if (!res.write(buf)) await new Promise<void>((r) => res.once('drain', () => r()));
        if (isLlm && capturedBytes < MAX_CAPTURE) {
          captured.push(buf);
          capturedBytes += buf.length;
        }
      }
    }
    res.end();
    if (!isLlm) return;

    const durationMs = Math.round(performance.now() - started);
    const text = Buffer.concat(captured).toString('utf8');
    const isSse = (upstream.headers.get('content-type') ?? '').includes('text/event-stream');
    const info: ResponseInfo = isSse ? parseSse(text) : parseJsonResponse(text);
    const usedModel = model ?? info.model;
    const costUsd = estimateCost(usedModel, info.usage);
    const ok = upstream.status < 400;
    const parts = [
      `HTTP ${upstream.status}`,
      info.usage.inputTokens !== undefined ? `in ${info.usage.inputTokens}` : undefined,
      info.usage.outputTokens !== undefined ? `out ${info.usage.outputTokens}` : undefined,
      info.tools.length ? `tools: ${info.tools.join(', ')}` : undefined,
    ].filter(Boolean);
    const events: AgentEvent[] = [
      createEvent({
        ...base,
        kind: 'step.end',
        step: {
          action: 'llm.call', category: 'communicate', target, status: ok ? 'ok' : 'error', durationMs,
          ...(costUsd !== undefined ? { costUsd } : {}), summary: redactSecrets(parts.join(' · ')),
        },
      }),
      ...info.tools.map((name) =>
        createEvent({ ...base, kind: 'step.end', step: { action: name, category: categorize(name), status: 'ok', summary: `requested by ${usedModel ?? 'model'}` } })),
    ];
    emit(events);
  }

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port ?? (Number(env('AGENTCITY_PROXY_PORT')) || DEFAULT_PROXY_PORT), host, () => {
      const port = (server.address() as AddressInfo).port;
      resolve({
        port,
        url: `http://${host}:${port}`,
        sessionId: processSession,
        close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }),
      });
    });
  });
}
