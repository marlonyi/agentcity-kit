import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { closeServer, hardenServer, listenOn, readSmallJson, sendJson, setSafeHeaders } from '@agent-city/engine';
import { createOidc, type Oidc, type OidcOptions } from './oidc.js';
import { ACCOUNT_PAGE } from './page.js';
import {
  LOGIN_COOKIE, LOGIN_MS, SESSION_COOKIE, cookie, csrfFor, csrfOk, newSession, readCookies, same, signLogin, verifyLogin, verifySession,
} from './session.js';
import { createServerStore, type ServerStore, type User } from './store.js';
import { createHub } from './hub.js';

/**
 * AgentCity team server (self-hosted, opt-in). People sign in with the company's OIDC provider; each PC
 * gets its own device token. Runs behind a TLS proxy: the public URL must be https except on localhost.
 */
export const SERVER_PROTOCOL = '0.1';
const MAX_EVENTS_PER_POST = 200;
const MAX_EVENTS_BODY = 512 * 1024;
const MAX_EVENTS_PER_SECOND = 100;
export type ServerOptions = {
  /** Where people reach the server, e.g. https://agentcity.example.com (no trailing slash). */
  publicUrl: string;
  dataDir: string;
  port?: number;
  host?: string;
  oidc: Omit<OidcOptions, 'redirectUri'>;
  /** Only verified e-mails of these domains may sign in (e.g. ['example.com']). */
  allowedDomains?: string[];
  /** Must be true to run without `allowedDomains` (then ANY account at the provider can sign in as a member). */
  allowAnyDomain?: boolean;
  /** Verified e-mails that are admins. Required: nobody becomes admin just by signing in first. */
  adminEmails: string[];
};
export type ServerHandle = { port: number; url: string; store: ServerStore; close(): Promise<void> };


/** Returns an error message, or null when the public URL is acceptable (https, or http on localhost). */
export function checkPublicUrl(u: string): string | null {
  let url: URL;
  try { url = new URL(u); } catch { return 'AGENTCITY_PUBLIC_URL must be a URL'; }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return 'AGENTCITY_PUBLIC_URL must be https:// (put the server behind a TLS proxy)';
  if (url.pathname !== '/' || url.search || url.hash) return 'AGENTCITY_PUBLIC_URL must be an origin without a path';
  return null;
}

export async function startTeamServer(opts: ServerOptions): Promise<ServerHandle> {
  const bad = checkPublicUrl(opts.publicUrl);
  if (bad) throw new Error(bad);
  const publicUrl = new URL(opts.publicUrl).origin;
  const secure = publicUrl.startsWith('https:');
  const domains = (opts.allowedDomains ?? []).map((d) => d.trim().toLowerCase()).filter(Boolean);
  const admins = (opts.adminEmails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!admins.length) throw new Error('AGENTCITY_ADMIN_EMAILS is required (who administers the server)');
  if (!domains.length && !opts.allowAnyDomain) {
    throw new Error('set AGENTCITY_ALLOWED_DOMAINS (e.g. example.com) or, deliberately, AGENTCITY_ALLOW_ANY_DOMAIN=1');
  }
  const store = createServerStore(opts.dataDir);
  store.pruneAccessLog();
  const secret = store.secret();
  let oidc: Oidc;
  try {
    oidc = await createOidc({ ...opts.oidc, redirectUri: `${publicUrl}/auth/callback` });
  } catch (e) {
    store.close();
    throw new Error(`OIDC discovery failed for ${opts.oidc.issuer}: ${(e as Error).message}`);
  }
  const sessionUser = (req: http.IncomingMessage): { user: User; raw: string } | undefined => {
    const raw = readCookies(req)[SESSION_COOKIE];
    const s = verifySession(secret, raw);
    const user = s ? store.user(s.userId) : undefined;
    return user?.active && raw && s && s.version === user.sessionVersion ? { user, raw } : undefined;
  };
  const clearLogin = cookie(LOGIN_COOKIE, '', { secure, maxAgeS: 0, path: '/auth/callback' });
  const hub = createHub();
  // Per PERSON (not per token, so extra tokens do not multiply it): a fixed one-second window of events.
  const rate = new Map<string, { start: number; n: number }>();
  const allow = (userId: string, n: number): boolean => {
    const now = Date.now();
    if (rate.size > 10_000) rate.clear(); // bounded: only signed-in people ever get an entry
    const r = rate.get(userId);
    if (!r || now - r.start >= 1000) { rate.set(userId, { start: now, n }); return n <= MAX_EVENTS_PER_SECOND; }
    r.n += n;
    return r.n <= MAX_EVENTS_PER_SECOND;
  };
  const bearer = (req: http.IncomingMessage) => {
    const h = String(req.headers.authorization ?? '');
    return h.startsWith('Bearer ') ? store.userForToken(h.slice(7).trim()) : undefined;
  };

  const route = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
    setSafeHeaders(res);
    if (secure) res.setHeader('strict-transport-security', 'max-age=31536000');
    const url = new URL(req.url ?? '/', publicUrl);
    const p = url.pathname;
    const m = req.method ?? 'GET';

    if (m === 'GET' && p === '/healthz') return sendJson(res, 200, { ok: true, name: 'agentcity-server', protocol: SERVER_PROTOCOL });

    if (m === 'GET' && p === '/auth/login') {
      const s = await oidc.start();
      // state, PKCE verifier and nonce travel in a signed cookie bound to this browser: no server-side map to fill
      const login = cookie(LOGIN_COOKIE, signLogin(secret, s), { secure, maxAgeS: LOGIN_MS / 1000, path: '/auth/callback' });
      res.writeHead(302, { location: s.url, 'set-cookie': login, 'cache-control': 'no-store' });
      return void res.end();
    }
    if (m === 'GET' && p === '/auth/callback') {
      const state = url.searchParams.get('state') ?? '';
      const l = verifyLogin(secret, readCookies(req)[LOGIN_COOKIE]);
      res.setHeader('set-cookie', clearLogin);
      if (!l || !same(l.state, state)) return sendJson(res, 400, { error: 'login expired or started in another browser, try again' });
      let who;
      try {
        who = await oidc.finish(url, { state, verifier: l.verifier, nonce: l.nonce });
      } catch (e) {
        const code = (e as { code?: unknown }).code;
        store.log('-', 'login.failed', typeof code === 'string' ? code.slice(0, 60) : (e as Error).name);
        return sendJson(res, 401, { error: 'sign-in failed' });
      }
      const domain = who.email.split('@')[1] ?? '';
      if (domains.length && (!who.emailVerified || !domains.includes(domain))) {
        store.log('-', 'login.rejected', `domain ${domain.slice(0, 80)}${who.emailVerified ? '' : ' (unverified)'}`);
        return sendJson(res, 403, { error: 'your account is not allowed on this server' });
      }
      const user = store.loginUser(who.sub, who.email, who.emailVerified, who.name, admins);
      if (!user.active) return sendJson(res, 403, { error: 'your account is deactivated' });
      res.writeHead(302, {
        location: '/', 'cache-control': 'no-store',
        'set-cookie': [clearLogin, cookie(SESSION_COOKIE, newSession(secret, user.id, user.sessionVersion), { secure })],
      });
      return void res.end();
    }

    if (m === 'GET' && p === '/') {
      const s = sessionUser(req);
      const nonce = randomBytes(16).toString('base64');
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
        'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
      });
      return void res.end(ACCOUNT_PAGE.replaceAll('__NONCE__', nonce).replace('__CSRF__', s ? csrfFor(secret, s.raw) : ''));
    }

    // Engines: device token (Bearer), never a browser session. The handle is always the server's.
    if (p === '/api/events' || p === '/api/stream' || p === '/api/whoami') {
      const dev = bearer(req);
      if (!dev) return sendJson(res, 401, { error: 'invalid or revoked device token' });
      if (m === 'POST' && p === '/api/events') {
        const body = await readSmallJson(req, MAX_EVENTS_BODY);
        // the token may have been revoked (or its owner deactivated) while the body was arriving
        const still = bearer(req);
        if (!still || still.tokenId !== dev.tokenId) return sendJson(res, 401, { error: 'invalid or revoked device token' });
        const list = Array.isArray(body) ? body : body ? [body] : [];
        if (!list.length || list.length > MAX_EVENTS_PER_POST) return sendJson(res, 400, { error: `send 1-${MAX_EVENTS_PER_POST} events (max ${MAX_EVENTS_BODY} bytes)` });
        if (!allow(dev.id, list.length)) return sendJson(res, 429, { error: 'too many events' });
        const accepted = hub.publish({ userId: dev.id, handle: dev.handle }, list);
        return sendJson(res, 200, { accepted, rejected: list.length - accepted });
      }
      if (m === 'GET' && p === '/api/whoami') return sendJson(res, 200, { handle: dev.handle, name: dev.name, protocol: SERVER_PROTOCOL });
      if (m === 'GET' && p === '/api/stream') {
        if (!hub.subscribe(res, { userId: dev.id, tokenId: dev.tokenId, handle: dev.handle })) return sendJson(res, 429, { error: 'too many streams' });
        return;
      }
      return sendJson(res, 405, { error: 'method not allowed' });
    }

    // Everything below needs a signed-in, active person; mutations also need the CSRF header.
    if (!p.startsWith('/api/') && p !== '/auth/logout') return sendJson(res, 404, { error: 'not found' });
    const s = sessionUser(req);
    if (!s) return sendJson(res, 401, { error: 'sign in first' });
    if (m !== 'GET' && !csrfOk(secret, s.raw, req.headers['x-agentcity-csrf'])) return sendJson(res, 403, { error: 'missing CSRF token' });
    const me = s.user;

    if (m === 'POST' && p === '/auth/logout') {
      store.endSessions(me); // every earlier cookie (e.g. a stolen one) stops working too
      store.log(me.handle, 'logout');
      res.writeHead(200, { 'content-type': 'application/json', 'set-cookie': cookie(SESSION_COOKIE, '', { secure, maxAgeS: 0 }) });
      return void res.end('{"ok":true}');
    }
    if (m === 'GET' && p === '/api/me') return sendJson(res, 200, { id: me.id, email: me.email, name: me.name, handle: me.handle, role: me.role });
    if (m === 'GET' && p === '/api/tokens') return sendJson(res, 200, store.tokens(me));
    if (m === 'POST' && p === '/api/tokens') {
      const body = (await readSmallJson(req)) as { name?: unknown } | undefined;
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      if (!name || name.length > 60) return sendJson(res, 400, { error: 'name must be 1-60 characters' });
      if (store.tokens(me).length >= 20) return sendJson(res, 400, { error: 'too many devices: revoke one first' });
      return sendJson(res, 200, store.createToken(me, name));
    }
    let mm = p.match(/^\/api\/tokens\/([A-Za-z0-9_-]{1,40})$/);
    if (m === 'DELETE' && mm) {
      if (!store.revokeToken(me, mm[1]!)) return sendJson(res, 404, { error: 'not found' });
      hub.kickToken(mm[1]!); // the device's live stream ends now, not at its next reconnect
      return sendJson(res, 200, { ok: true });
    }

    if (me.role !== 'admin') return sendJson(res, 403, { error: 'admins only' });
    if (m === 'GET' && p === '/api/users') return sendJson(res, 200, store.users());
    if (m === 'GET' && p === '/api/access-log') return sendJson(res, 200, store.accessLog());
    mm = p.match(/^\/api\/users\/([A-Za-z0-9_-]{1,40})\/active$/);
    if (m === 'POST' && mm) {
      const body = (await readSmallJson(req)) as { active?: unknown } | undefined;
      if (typeof body?.active !== 'boolean') return sendJson(res, 400, { error: 'active must be true or false' });
      const u = store.setActive(me, mm[1]!, body.active);
      if (u && !u.active) { hub.kickUser(u.id); hub.forget(u.handle); }
      return u ? sendJson(res, 200, u) : sendJson(res, 404, { error: 'not found (or yourself)' });
    }
    return sendJson(res, 404, { error: 'not found' });
  };

  const server = http.createServer((req, res) => {
    route(req, res).catch(() => { if (!res.headersSent) sendJson(res, 500, { error: 'internal error' }); else res.end(); });
  });
  hardenServer(server, { maxConnections: 512 });
  let port: number;
  try {
    // Without https the server only listens on this machine: plain-HTTP sessions never cross the network.
    port = await listenOn(server, opts.port ?? 8443, opts.host ?? (secure ? '0.0.0.0' : '127.0.0.1'));
  } catch (e) {
    store.close();
    throw e;
  }
  return {
    port, url: publicUrl, store,
    async close() {
      hub.close();
      await closeServer(server);
      store.close();
    },
  };
}
