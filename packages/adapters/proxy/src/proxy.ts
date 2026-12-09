import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { categorize, createEvent, engineUrl, newId, redactSecrets, type AgentEvent } from '@agent-city/spec';
import { estimateCost, parseJsonResponse, parseSse, type Provider, type ResponseInfo } from './parse.js';
import { decideRoute, rewriteRequestForRoute, type AgentRole, type RouteConfig, type RouteMode } from './router.js';

export const DEFAULT_PROXY_PORT = 4318;
const MAX_CAPTURE = 8 * 1024 * 1024;
const SESSION_HEADER = 'x-agentcity-session';
const ROLE_HEADER = 'x-agentcity-role';
const HOP_BY_HOP = new Set([
  'host', 'connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer',
  'content-length', 'accept-encoding', SESSION_HEADER, ROLE_HEADER,
]);

export type ProxyOptions = {
  port?: number;
  host?: string;
  openaiBaseUrl?: string;
  anthropicBaseUrl?: string;
  geminiBaseUrl?: string;
  /** Optional active model router (auto/budget downgrade across Anthropic, OpenAI, and Google Gemini). */
  route?: RouteConfig;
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

function defaultRouteFromEnv(): RouteConfig | undefined {
  const mode = env('AGENTCITY_PROXY_ROUTE') as RouteMode | undefined;
  if (mode !== 'auto' && mode !== 'budget' && mode !== 'orchestrate') return undefined;
  const budget = Number(env('AGENTCITY_PROXY_BUDGET'));
  return {
    mode,
    ...(Number.isFinite(budget) && budget > 0 ? { budgetTokens: budget } : {}),
  };
}

export function resolveUpstream(base: string, path: string): string {
  const b = base.replace(/\/+$/, '');
  return b.endsWith('/v1') && path.startsWith('/v1') ? b + path.slice(3) : b + path;
}

export function providerFor(path: string): Provider {
  if (path.startsWith('/v1/messages')) return 'anthropic';
  if (/^\/v1(beta)?\/models\//.test(path)) return 'google';
  return 'openai';
}

/** Extracts the model id from a Gemini path like `/v1beta/models/gemini-2.5-pro:generateContent`. */
export function extractGeminiModel(path: string): string | undefined {
  const m = path.match(/^\/v1(?:beta)?\/models\/([^/:]+)/);
  return m?.[1];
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

/** Starts the local LLM API proxy (OpenAI, Anthropic, Google Gemini) with optional active model routing. */
export function startProxy(opts: ProxyOptions = {}): Promise<RunningProxy> {
  const host = opts.host ?? '127.0.0.1';
  const openai = opts.openaiBaseUrl ?? env('AGENTCITY_OPENAI_UPSTREAM') ?? env('OPENAI_BASE_URL') ?? 'https://api.openai.com';
  const anthropic = opts.anthropicBaseUrl ?? env('AGENTCITY_ANTHROPIC_UPSTREAM') ?? env('ANTHROPIC_BASE_URL') ?? 'https://api.anthropic.com';
  const gemini = opts.geminiBaseUrl ?? env('AGENTCITY_GEMINI_UPSTREAM') ?? env('GEMINI_BASE_URL') ?? 'https://generativelanguage.googleapis.com';
  const routeConfig = opts.route ?? defaultRouteFromEnv();
  const emitRaw = opts.emit ?? engineEmitter(opts.engine ?? engineUrl());
  const emit = (events: AgentEvent[]): void => {
    try {
      emitRaw(events);
    } catch {
      /* never break the proxied call */
    }
  };
  const processSession = `proxy-${newId()}`;
  const sessionTokenTotals = new Map<string, number>();

  const server = http.createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'agentcity-proxy: upstream unreachable' } }));
    });
  });

  async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const rawUrl = req.url ?? '/';
    const path = rawUrl.split('?')[0] ?? '/';
    const provider = providerFor(path);
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const origBody = Buffer.concat(chunks);
    const bodyText = origBody.toString('utf8');

    let model: string | undefined = provider === 'google' ? extractGeminiModel(path) : undefined;
    let streamReq = provider === 'google' && /:streamGenerateContent/.test(path);
    try {
      const j = JSON.parse(bodyText) as { model?: unknown; stream?: unknown };
      if (typeof j.model === 'string') model = j.model;
      if (j.stream === true) streamReq = true;
    } catch {
      /* not JSON */
    }

    const sessionHeader = req.headers[SESSION_HEADER];
    const sessionId = typeof sessionHeader === 'string' && sessionHeader ? sessionHeader : processSession;
    const isLlm =
      req.method === 'POST' &&
      (/^\/v1\/(chat\/completions|responses|messages)$/.test(path) ||
        /^\/v1(?:beta)?\/models\/[^/:]+:(?:generateContent|streamGenerateContent)$/.test(path));

    const roleHeader = req.headers[ROLE_HEADER];
    const roleRaw = typeof roleHeader === 'string' ? roleHeader.trim().toLowerCase() : '';
    const role: AgentRole | undefined =
      roleRaw === 'orchestrator' || roleRaw === 'executor' || roleRaw === 'reader' ? roleRaw : undefined;

    // Active multi-provider model routing (opt-in)
    const decision = isLlm
      ? decideRoute({
          provider,
          model,
          bodyText,
          sessionTokens: sessionTokenTotals.get(sessionId) ?? 0,
          role,
          config: routeConfig,
        })
      : { routed: false, fromModel: model ?? '', toModel: model ?? '', reason: 'none' as const };

    const rewritten = rewriteRequestForRoute(provider, rawUrl, origBody, decision);
    const effectiveModel = decision.routed ? decision.toModel : model;
    const targetPath = rewritten.url.split('?')[0] ?? path;

    const base = {
      source: { tool: 'proxy' },
      session: { id: sessionId },
      agent: { id: 'proxy', ...(effectiveModel ? { model: redactSecrets(effectiveModel) } : {}) },
    };
    const target = `${provider}:${targetPath}`;
    const routeTag = decision.routed ? ` [routed ${decision.fromModel} -> ${decision.toModel} (${decision.reason})]` : '';

    if (isLlm) {
      emit([
        createEvent({
          ...base,
          kind: 'step.start',
          step: {
            action: 'llm.call',
            category: 'communicate',
            target,
            summary: effectiveModel ? `${effectiveModel}${streamReq ? ' (stream)' : ''}${routeTag}` : undefined,
          },
        }),
      ]);
    }

    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (v === undefined || HOP_BY_HOP.has(k.toLowerCase())) continue;
      headers.set(k, Array.isArray(v) ? v.join(', ') : v);
    }
    headers.set('accept-encoding', 'identity');
    const upstreamBase = provider === 'anthropic' ? anthropic : provider === 'google' ? gemini : openai;
    const started = performance.now();
    let upstream: Response;
    try {
      upstream = await fetch(resolveUpstream(upstreamBase, rewritten.url), {
        method: req.method,
        headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : new Uint8Array(rewritten.body),
      });
    } catch (e) {
      if (isLlm) {
        emit([
          createEvent({
            ...base,
            kind: 'step.end',
            step: {
              action: 'llm.call',
              category: 'communicate',
              target,
              status: 'error',
              durationMs: Math.round(performance.now() - started),
              summary: 'upstream unreachable',
            },
          }),
        ]);
      }
      throw e;
    }

    const outHeaders: Record<string, string> = {};
    upstream.headers.forEach((v, k) => {
      if (!HOP_BY_HOP.has(k) && k !== 'content-encoding') outHeaders[k] = v;
    });
    if (decision.routed) {
      outHeaders['x-agentcity-routed-from'] = decision.fromModel;
      outHeaders['x-agentcity-routed-to'] = decision.toModel;
      outHeaders['x-agentcity-route-reason'] = decision.reason;
    }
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
    const usedModel = effectiveModel ?? info.model;
    const costUsd = estimateCost(usedModel, info.usage);
    const callTokens = (info.usage.inputTokens ?? 0) + (info.usage.outputTokens ?? 0);
    if (callTokens > 0) {
      sessionTokenTotals.set(sessionId, (sessionTokenTotals.get(sessionId) ?? 0) + callTokens);
    }

    const ok = upstream.status < 400;
    const parts = [
      `HTTP ${upstream.status}`,
      info.usage.inputTokens !== undefined ? `in ${info.usage.inputTokens}` : undefined,
      info.usage.outputTokens !== undefined ? `out ${info.usage.outputTokens}` : undefined,
      info.tools.length ? `tools: ${info.tools.join(', ')}` : undefined,
      decision.routed ? `routed ${decision.fromModel}->${decision.toModel} (${decision.reason})` : undefined,
    ].filter(Boolean);
    const events: AgentEvent[] = [
      createEvent({
        ...base,
        kind: 'step.end',
        step: {
          action: 'llm.call',
          category: 'communicate',
          target,
          status: ok ? 'ok' : 'error',
          durationMs,
          ...(costUsd !== undefined ? { costUsd } : {}),
          summary: redactSecrets(parts.join(' · ')),
        },
      }),
      ...info.tools.map((name) =>
        createEvent({
          ...base,
          kind: 'step.end',
          step: { action: name, category: categorize(name), status: 'ok', summary: `requested by ${usedModel ?? 'model'}` },
        }),
      ),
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
