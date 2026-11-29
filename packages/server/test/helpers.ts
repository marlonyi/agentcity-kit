import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startTeamServer, type ServerHandle, type ServerOptions } from '../src/index.js';
import { startFakeOidc, type FakeOidc, type FakeUser } from './fake-oidc.js';

export type Env = { idp: FakeOidc; srv: ServerHandle; dir: string; base: string; close(): Promise<void> };

export async function bootServer(over: Partial<ServerOptions> = {}): Promise<Env> {
  const idp = await startFakeOidc();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-server-'));
  // the public URL must name the real port: pick one before listening
  const port = 47000 + Math.floor(Math.random() * 1500);
  const srv = await startTeamServer({
    publicUrl: `http://127.0.0.1:${port}`, dataDir: dir, port, adminEmails: ['ana@example.com'], allowAnyDomain: true,
    oidc: { issuer: idp.issuer, clientId: idp.clientId, clientSecret: idp.clientSecret, allowInsecureIssuer: true },
    ...over,
  });
  return {
    idp, srv, dir, base: srv.url,
    async close() { await srv.close(); await idp.close(); fs.rmSync(dir, { recursive: true, force: true }); },
  };
}

const firstCookie = (r: Response, name: string): string | undefined =>
  r.headers.getSetCookie().map((c) => c.split(';')[0]!).find((c) => c.startsWith(`${name}=`) && c.length > name.length + 1);

/** Signs `who` in through the fake provider and returns the session cookie. */
export async function signInAs(env: Env, who: FakeUser): Promise<string> {
  env.idp.next = who;
  const a = await fetch(`${env.base}/auth/login`, { redirect: 'manual' });
  const login = firstCookie(a, 'acs_login')!;
  const b = await fetch(a.headers.get('location')!, { redirect: 'manual' });
  const c = await fetch(b.headers.get('location')!, { redirect: 'manual', headers: { cookie: login } });
  const s = firstCookie(c, 'acs_session');
  if (!s) throw new Error(`sign-in failed: ${c.status}`);
  return s;
}

/** Signs in and creates a device token; returns { cookie, token, tokenId }. */
export async function deviceFor(env: Env, who: FakeUser): Promise<{ cookie: string; token: string; tokenId: string; csrf: string }> {
  const cookie = await signInAs(env, who);
  const html = await (await fetch(`${env.base}/`, { headers: { cookie } })).text();
  const csrf = /name="agentcity-csrf" content="([^"]*)"/.exec(html)![1]!;
  const r = await fetch(`${env.base}/api/tokens`, {
    method: 'POST', headers: { cookie, 'content-type': 'application/json', 'x-agentcity-csrf': csrf }, body: JSON.stringify({ name: 'pc' }),
  });
  const j = (await r.json()) as { id: string; token: string };
  return { cookie, token: j.token, tokenId: j.id, csrf };
}

export const ANA: FakeUser = { sub: 'u-ana', email: 'ana@example.com', name: 'Ana' };
export const BETO: FakeUser = { sub: 'u-beto', email: 'beto@example.com', name: 'Beto' };
