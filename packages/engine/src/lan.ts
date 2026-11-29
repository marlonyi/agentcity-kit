import http from 'node:http';
import os from 'node:os';
import { randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Shared hardening for the opt-in listeners reachable from the local network (phone approvals, team city).
 * The engine itself never uses this: it stays on 127.0.0.1.
 */

const MAX_FAILURES = 10;
const LOCK_MS = 60_000;
const MAX_TRACKED_CLIENTS = 1_000;
const BODY_TIMEOUT_MS = 5_000;

export const newLanToken = (): string => randomBytes(32).toString('base64url');

/** LAN IPv4 addresses another device could reach (no loopback, no link-local). */
export function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push(a.address);
    }
  }
  return out;
}

export type LanGuard = {
  /** null when authorized; otherwise the status to answer (401, or 429 for a locked client). */
  check(req: http.IncomingMessage): null | 401 | 429;
};

/**
 * Bearer-token check with failures tracked per client address: a device without the token can only lock
 * itself out, never the one that has it (a valid token is always accepted).
 */
export function createLanGuard(token: string): LanGuard {
  const expected = Buffer.from(`Bearer ${token}`);
  const failures = new Map<string, { n: number; lockedUntil: number }>();
  return {
    check(req) {
      const got = Buffer.from(String(req.headers.authorization ?? ''));
      if (got.length === expected.length && timingSafeEqual(got, expected)) return null;
      const key = req.socket.remoteAddress ?? '?';
      const now = Date.now();
      const f = failures.get(key) ?? { n: 0, lockedUntil: 0 };
      if (now < f.lockedUntil) return 429;
      if (f.lockedUntil && now >= f.lockedUntil) { f.n = 0; f.lockedUntil = 0; }
      if (++f.n >= MAX_FAILURES) f.lockedUntil = now + LOCK_MS;
      if (failures.size >= MAX_TRACKED_CLIENTS && !failures.has(key)) failures.clear();
      failures.set(key, f);
      return f.lockedUntil ? 429 : 401;
    },
  };
}

/** Never let slow or numerous LAN connections tie up the engine process. */
export function hardenServer(server: http.Server, opts: { maxConnections?: number; requestTimeoutMs?: number } = {}): void {
  server.requestTimeout = opts.requestTimeoutMs ?? 10_000;
  server.headersTimeout = 5_000;
  server.keepAliveTimeout = 5_000;
  server.maxConnections = opts.maxConnections ?? 32;
}

export function setSafeHeaders(res: http.ServerResponse): void {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('x-frame-options', 'DENY');
}

export function sendJson(res: http.ServerResponse, code: number, body: unknown): void {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

/** JSON body up to maxBytes, with a time limit. Resolves undefined when too big, slow or invalid. */
export function readSmallJson(req: http.IncomingMessage, maxBytes = 4 * 1024): Promise<unknown> {
  return new Promise((resolve) => {
    let size = 0;
    const chunks: Buffer[] = [];
    const timer = setTimeout(() => { resolve(undefined); req.destroy(); }, BODY_TIMEOUT_MS);
    const done = (v: unknown): void => { clearTimeout(timer); resolve(v); };
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > maxBytes) { done(undefined); req.destroy(); } else chunks.push(c);
    });
    req.on('end', () => { try { done(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { done(undefined); } });
    req.on('error', () => done(undefined));
  });
}

export async function listenOn(server: http.Server, port: number, host: string): Promise<number> {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => { server.off('error', reject); resolve(); });
  });
  const addr = server.address();
  return typeof addr === 'object' && addr ? addr.port : 0;
}

export const closeServer = (server: http.Server): Promise<void> =>
  new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); });
