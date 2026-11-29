import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkPublicUrl, createOidc, startTeamServer, verifySession, type ServerHandle, type ServerOptions } from '../src/index.js';
import { startFakeOidc, type FakeOidc } from './fake-oidc.js';

let idp: FakeOidc | undefined;
let srv: ServerHandle | undefined;
let dir: string | undefined;
afterEach(async () => {
  await srv?.close();
  await idp?.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  srv = undefined; idp = undefined; dir = undefined;
});

async function boot(over: Partial<ServerOptions> = {}): Promise<string> {
  idp = await startFakeOidc();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-server-'));
  // the public URL must name the real port: pick one before listening
  const port = 47000 + Math.floor(Math.random() * 1500);
  srv = await startTeamServer({
    publicUrl: `http://127.0.0.1:${port}`, dataDir: dir, port, adminEmails: ['ana@example.com'], allowAnyDomain: true,
    oidc: { issuer: idp.issuer, clientId: idp.clientId, clientSecret: idp.clientSecret, allowInsecureIssuer: true },
    ...over,
  });
  return srv.url;
}

const firstCookie = (r: Response, name: string): string | undefined =>
  r.headers.getSetCookie().map((c) => c.split(';')[0]!).find((c) => c.startsWith(`${name}=`) && c.length > name.length + 1);

/** Follows the OIDC redirects by hand, carrying the login cookie like a browser would. */
async function signIn(base: string): Promise<{ cookie?: string; res: Response }> {
  const a = await fetch(`${base}/auth/login`, { redirect: 'manual' });
  const login = firstCookie(a, 'acs_login')!;
  const b = await fetch(a.headers.get('location')!, { redirect: 'manual' });
  const res = await fetch(b.headers.get('location')!, { redirect: 'manual', headers: { cookie: login } });
  const cookie = firstCookie(res, 'acs_session');
  return { res, ...(cookie ? { cookie } : {}) };
}
async function csrf(base: string, cookie: string): Promise<string> {
  const html = await (await fetch(`${base}/`, { headers: { cookie } })).text();
  return /name="agentcity-csrf" content="([^"]*)"/.exec(html)![1]!;
}
const call = async (base: string, cookie: string, p: string, method = 'GET', body?: unknown, token?: string) => {
  const r = await fetch(base + p, {
    method, headers: { cookie, 'content-type': 'application/json', ...(token !== undefined ? { 'x-agentcity-csrf': token } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, json: await r.json() as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
};

describe('team server: SSO and accounts', () => {
  it('signs in through OIDC; admins come from configuration, not from being first', async () => {
    const base = await boot();
    idp!.next = { sub: 'u-beto', email: 'beto@example.com', name: 'Beto' };
    const beto = await signIn(base); // first ever, still a member
    expect((await call(base, beto.cookie!, '/api/me')).json).toMatchObject({ handle: 'beto', role: 'member' });
    expect((await call(base, beto.cookie!, '/api/users')).status).toBe(403);
    expect((await call(base, beto.cookie!, '/api/access-log')).status).toBe(403);

    idp!.next = { sub: 'u-ana', email: 'ana@example.com', name: 'Ana López' };
    const ana = await signIn(base);
    expect(ana.res.status).toBe(302);
    expect((await call(base, ana.cookie!, '/api/me')).json).toMatchObject({ email: 'ana@example.com', handle: 'ana', role: 'admin' });
  });

  it('refuses to start without admins or without a domain policy', async () => {
    await expect(boot({ adminEmails: [] })).rejects.toThrow(/ADMIN_EMAILS/);
    await idp?.close(); idp = undefined;
    await expect(boot({ allowAnyDomain: false })).rejects.toThrow(/ALLOWED_DOMAINS/);
  });

  it('rejects other domains and unverified or unstated e-mails when domains are restricted', async () => {
    const base = await boot({ allowedDomains: ['example.com'], allowAnyDomain: false });
    idp!.next = { sub: 'x', email: 'eve@evil.test', name: 'Eve' };
    expect((await signIn(base)).res.status).toBe(403);
    idp!.next = { sub: 'y', email: 'sam@example.com', name: 'Sam', emailVerified: false };
    expect((await signIn(base)).res.status).toBe(403);
    idp!.next = { sub: 'w', email: 'wil@example.com', name: 'Wil', omitVerified: true }; // no email_verified claim
    expect((await signIn(base)).res.status).toBe(403);
    idp!.next = { sub: 'z', email: 'zoe@example.com', name: 'Zoe' };
    expect((await signIn(base)).cookie).toBeDefined();
    const log = JSON.stringify(srv!.store.accessLog());
    expect(log).not.toContain('eve@evil.test'); // only the domain of a rejected outsider is kept
  });

  it('binds the callback to the browser that started the login (no login CSRF), once', async () => {
    const base = await boot();
    const a = await fetch(`${base}/auth/login`, { redirect: 'manual' });
    const login = firstCookie(a, 'acs_login')!;
    const b = await fetch(a.headers.get('location')!, { redirect: 'manual' });
    const cb = b.headers.get('location')!;
    expect((await fetch(cb, { redirect: 'manual' })).status).toBe(400); // victim's browser: no login cookie
    const forged = new URL(cb); forged.searchParams.set('state', 'not-mine');
    expect((await fetch(forged, { redirect: 'manual', headers: { cookie: login } })).status).toBe(400);
    expect((await fetch(cb, { redirect: 'manual', headers: { cookie: login } })).status).toBe(302);
    expect((await fetch(cb, { redirect: 'manual', headers: { cookie: login } })).status).toBe(401); // code used once at the IdP
  });

  it('many anonymous /auth/login calls never block other people', async () => {
    const base = await boot();
    await Promise.all(Array.from({ length: 60 }, () => fetch(`${base}/auth/login`, { redirect: 'manual' })));
    expect((await signIn(base)).cookie).toBeDefined();
  });

  it('logout ends the session everywhere, including copies of the cookie', async () => {
    const base = await boot();
    const { cookie } = await signIn(base);
    const t = await csrf(base, cookie!);
    expect((await call(base, cookie!, '/auth/logout', 'POST', undefined, t)).status).toBe(200);
    expect((await call(base, cookie!, '/api/me')).status).toBe(401);
  });

  it('ignores tampered, expired and malformed cookies', async () => {
    const base = await boot();
    const { cookie } = await signIn(base);
    const tampered = cookie!.replace(/\.(\d+)\./, (_m, v: string) => `.${Number(v) + 1}.`);
    expect((await call(base, tampered, '/api/me')).status).toBe(401);
    expect(verifySession(srv!.store.secret(), decodeURIComponent(cookie!.split('=')[1]!), Date.now() + 13 * 3600 * 1000)).toBeUndefined();
    expect((await fetch(`${base}/`, { headers: { cookie: 'acs_session=%E0%A4%A' } })).status).toBe(200);
    expect((await fetch(`${base}/api/me`, { headers: { cookie: 'acs_session=%E0%A4%A' } })).status).toBe(401);
  });

  it('device tokens: shown once, stored hashed, need CSRF, revocable only by their owner', async () => {
    const base = await boot();
    const { cookie } = await signIn(base);
    expect((await call(base, cookie!, '/api/tokens', 'POST', { name: 'portátil' })).status).toBe(403); // no CSRF header
    const t = await csrf(base, cookie!);
    const created = await call(base, cookie!, '/api/tokens', 'POST', { name: 'portátil' }, t);
    expect(created.json.token).toMatch(/^acs_/);
    expect(srv!.store.userForToken(created.json.token)?.handle).toBe('ana');
    expect(fs.readFileSync(path.join(dir!, 'server.db')).includes(Buffer.from(created.json.token))).toBe(false);
    const list = await call(base, cookie!, '/api/tokens');
    expect(JSON.stringify(list.json)).not.toContain('acs_');

    idp!.next = { sub: 'u-beto', email: 'beto@example.com', name: 'Beto' };
    const beto = (await signIn(base)).cookie!;
    const tb = await csrf(base, beto);
    expect((await call(base, beto, `/api/tokens/${created.json.id}`, 'DELETE', undefined, tb)).status).toBe(404);
    expect((await call(base, cookie!, `/api/tokens/${created.json.id}`, 'DELETE', undefined, t)).status).toBe(200);
    expect(srv!.store.userForToken(created.json.token)).toBeUndefined();
  });

  it('deactivating a member revokes their tokens and every session', async () => {
    const base = await boot();
    const ana = (await signIn(base)).cookie!;
    idp!.next = { sub: 'u-beto', email: 'beto@example.com', name: 'Beto' };
    const beto = (await signIn(base)).cookie!;
    const tb = await csrf(base, beto);
    const tok = (await call(base, beto, '/api/tokens', 'POST', { name: 'pc' }, tb)).json.token as string;
    const users = (await call(base, ana, '/api/users')).json as { id: string; handle: string }[];
    const betoId = users.find((u) => u.handle === 'beto')!.id;
    const ta = await csrf(base, ana);
    expect((await call(base, ana, `/api/users/${betoId}/active`, 'POST', { active: false }, ta)).status).toBe(200);
    expect(srv!.store.userForToken(tok)).toBeUndefined();
    expect((await call(base, beto, '/api/me')).status).toBe(401);
    expect(((await call(base, ana, '/api/access-log')).json as { action: string }[]).map((x) => x.action)).toContain('user.deactivated');
    const anaId = users.find((u) => u.handle === 'ana')!.id;
    expect((await call(base, ana, `/api/users/${anaId}/active`, 'POST', { active: false }, ta)).status).toBe(404); // not yourself
  });

  it('serves the account page with CSP, HSTS only on https, and no secret in it', async () => {
    const base = await boot();
    const r = await fetch(`${base}/`);
    expect(r.headers.get('content-security-policy')).toMatch(/script-src 'nonce-/);
    expect(r.headers.get('strict-transport-security')).toBeNull();
    expect(await r.text()).toContain('agentcity-csrf" content=""');
  });
});

describe('configuration guards', () => {
  it('requires https except on localhost', () => {
    expect(checkPublicUrl('https://agentcity.example.com')).toBeNull();
    expect(checkPublicUrl('http://localhost:8443')).toBeNull();
    expect(checkPublicUrl('http://agentcity.example.com')).toMatch(/https/);
    expect(checkPublicUrl('https://example.com/agentcity')).toMatch(/without a path/);
  });
  it('refuses an insecure (http) issuer that is not local', async () => {
    await expect(createOidc({ issuer: 'http://idp.example.com', clientId: 'x', redirectUri: 'http://localhost/cb', allowInsecureIssuer: true }))
      .rejects.toThrow(/only for a local test provider/);
  });
});
