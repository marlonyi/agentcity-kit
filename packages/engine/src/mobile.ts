import http from 'node:http';
import os from 'node:os';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { redactSecrets, type ApprovalDecision, type PendingApproval } from '@agentcity/spec';
import { MOBILE_PAGE } from './mobile-page.js';

/**
 * Opt-in approval page for a phone on the same network.
 *
 * A separate listener from the engine (which stays on 127.0.0.1). It exposes ONLY the list of pending
 * approvals (reduced and redacted) and the allow/deny decision: no events, memory, policies or hooks.
 * Every API call needs the per-start token, which travels in the QR link's #fragment (never in a URL
 * the server logs or a Referer). Repeated bad tokens lock the API for a while.
 */
export type MobileOptions = {
  /** Port for the phone page. Default 0 (any free port). */
  port?: number;
  /** Interface to bind. Default 0.0.0.0 (all; the token protects every API call). */
  host?: string;
  /** Fixed token (tests). Default: 32 random bytes, new on every start. */
  token?: string;
};
export type MobileApproval = {
  requestId: string; createdAt: string; tool: string; action?: string; target?: string;
  category?: string; project?: string; reason?: string;
};
export type MobileHandle = { port: number; token: string; urls: string[]; close(): Promise<void> };

const MAX_BODY = 4 * 1024;
const MAX_FAILURES = 10;
const LOCK_MS = 60_000;
const BODY_TIMEOUT_MS = 5_000;
const MAX_TRACKED_CLIENTS = 1_000;

/** LAN IPv4 addresses a phone could reach (no loopback, no link-local). */
export function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push(a.address);
    }
  }
  return out;
}

export function toMobileApproval(a: PendingApproval): MobileApproval {
  const ev = a.event;
  const clip = (s: string | undefined, n: number): string | undefined => (s ? redactSecrets(s).slice(0, n) : undefined);
  return {
    requestId: a.requestId,
    createdAt: a.createdAt,
    tool: clip(ev.source.tool, 40) ?? '?',
    ...(ev.step?.action ? { action: clip(ev.step.action, 80) } : {}),
    ...(ev.step?.target ? { target: clip(ev.step.target, 500) } : {}),
    ...(ev.step?.category ? { category: ev.step.category } : {}),
    ...(ev.session.project ? { project: clip(ev.session.project, 80) } : {}),
    ...(a.reason ? { reason: clip(a.reason, 200) } : {}),
  };
}

export async function startMobileApprovals(
  deps: { list: () => PendingApproval[]; decide: (requestId: string, d: ApprovalDecision) => boolean },
  opts: MobileOptions = {},
): Promise<MobileHandle> {
  const token = opts.token ?? randomBytes(32).toString('base64url');
  const expected = Buffer.from(`Bearer ${token}`);
  // Failed attempts are tracked per client address: a device without the token can only lock itself out,
  // never the phone that has it (a valid token is always accepted).
  const failures = new Map<string, { n: number; lockedUntil: number }>();
  const clientOf = (req: http.IncomingMessage): string => req.socket.remoteAddress ?? '?';

  const authorized = (req: http.IncomingMessage): boolean => {
    const got = Buffer.from(String(req.headers.authorization ?? ''));
    return got.length === expected.length && timingSafeEqual(got, expected);
  };

  const json = (res: http.ServerResponse, code: number, body: unknown): void => {
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  const readBody = (req: http.IncomingMessage): Promise<unknown> =>
    new Promise((resolve) => {
      let size = 0;
      const chunks: Buffer[] = [];
      const timer = setTimeout(() => { resolve(undefined); req.destroy(); }, BODY_TIMEOUT_MS);
      const done = (v: unknown): void => { clearTimeout(timer); resolve(v); };
      req.on('data', (c: Buffer) => {
        size += c.length;
        if (size > MAX_BODY) { done(undefined); req.destroy(); } else chunks.push(c);
      });
      req.on('end', () => { try { done(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { done(undefined); } });
      req.on('error', () => done(undefined));
    });

  const server = http.createServer((req, res) => {
    void (async () => {
      res.setHeader('x-content-type-options', 'nosniff');
      res.setHeader('referrer-policy', 'no-referrer');
      res.setHeader('x-frame-options', 'DENY');
      const p = new URL(req.url ?? '/', 'http://x').pathname;
      const m = req.method ?? 'GET';

      if (m === 'GET' && p === '/') {
        const nonce = randomBytes(16).toString('base64');
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
        });
        return res.end(MOBILE_PAGE.replaceAll('__NONCE__', nonce));
      }
      if (!p.startsWith('/api/')) return json(res, 404, { error: 'not found' });

      if (!authorized(req)) {
        const key = clientOf(req);
        const now = Date.now();
        const f = failures.get(key) ?? { n: 0, lockedUntil: 0 };
        if (now < f.lockedUntil) return json(res, 429, { error: 'too many attempts' });
        if (f.lockedUntil && now >= f.lockedUntil) { f.n = 0; f.lockedUntil = 0; }
        if (++f.n >= MAX_FAILURES) f.lockedUntil = now + LOCK_MS;
        if (failures.size >= MAX_TRACKED_CLIENTS && !failures.has(key)) failures.clear();
        failures.set(key, f);
        return json(res, f.lockedUntil ? 429 : 401, { error: f.lockedUntil ? 'too many attempts' : 'unauthorized' });
      }

      if (m === 'GET' && p === '/api/approvals') return json(res, 200, deps.list().map(toMobileApproval));
      const mm = p.match(/^\/api\/approvals\/([A-Za-z0-9_.:-]{1,128})$/);
      if (m === 'POST' && mm) {
        const body = (await readBody(req)) as { decision?: unknown } | undefined;
        const decision = body?.decision;
        if (decision !== 'allow' && decision !== 'deny') return json(res, 400, { error: 'invalid decision' });
        if (!deps.decide(mm[1]!, { decision, by: 'mobile' })) return json(res, 404, { error: 'approval not found' });
        return json(res, 200, { ok: true });
      }
      return json(res, 404, { error: 'not found' });
    })().catch(() => { if (!res.headersSent) json(res, 500, { error: 'internal error' }); else res.end(); });
  });

  // Reachable from the LAN: never let slow or numerous connections tie up the engine process.
  server.requestTimeout = 10_000;
  server.headersTimeout = 5_000;
  server.keepAliveTimeout = 5_000;
  server.maxConnections = 32;

  const host = opts.host ?? '0.0.0.0';
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port ?? 0, host, () => { server.off('error', reject); resolve(); });
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const hosts = host === '0.0.0.0' ? lanAddresses() : [host];
  return {
    port,
    token,
    urls: hosts.map((h) => `http://${h}:${port}/#t=${token}`),
    close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }),
  };
}
