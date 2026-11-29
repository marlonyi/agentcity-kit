import { createHmac, timingSafeEqual } from 'node:crypto';
import type http from 'node:http';

/**
 * Web session: a signed cookie `acs_session=<userId>.<version>.<expiresAt>.<hmac>` (HttpOnly, SameSite=Lax,
 * Secure on https). `version` is the user's session version: logout and deactivation bump it, so every
 * earlier cookie stops working at once. Mutating calls also need `x-agentcity-csrf`, derived from the cookie.
 *
 * Login: `acs_login` (Path=/auth/callback, 10 min) carries the signed OIDC state, PKCE verifier and nonce,
 * which binds the callback to the browser that started it (no login CSRF) and needs no server-side map.
 */
export const SESSION_COOKIE = 'acs_session';
export const LOGIN_COOKIE = 'acs_login';
const SESSION_MS = 12 * 60 * 60 * 1000;
export const LOGIN_MS = 10 * 60 * 1000;

const sign = (secret: Buffer, data: string): string => createHmac('sha256', secret).update(data).digest('base64url');
export const same = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function readCookies(req: http.IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* malformed cookie: ignore */ }
  }
  return out;
}

export function cookie(name: string, value: string, o: { secure: boolean; maxAgeS?: number; path?: string }): string {
  return [
    `${name}=${encodeURIComponent(value)}`, `Path=${o.path ?? '/'}`, 'HttpOnly', 'SameSite=Lax',
    ...(o.secure ? ['Secure'] : []), ...(o.maxAgeS !== undefined ? [`Max-Age=${o.maxAgeS}`] : []),
  ].join('; ');
}

export function newSession(secret: Buffer, userId: string, version: number, nowMs = Date.now()): string {
  const data = `${userId}.${version}.${nowMs + SESSION_MS}`;
  return `${data}.${sign(secret, data)}`;
}

/** { userId, version } of a validly signed, unexpired cookie; the caller checks the version against the user. */
export function verifySession(secret: Buffer, value: string | undefined, nowMs = Date.now()): { userId: string; version: number } | undefined {
  if (!value || value.length > 200) return undefined;
  const parts = value.split('.');
  if (parts.length !== 4) return undefined;
  const [id, ver, exp, mac] = parts as [string, string, string, string];
  if (!same(mac, sign(secret, `${id}.${ver}.${exp}`))) return undefined;
  if (!(Number(exp) > nowMs) || !/^\d+$/.test(ver)) return undefined;
  return { userId: id, version: Number(ver) };
}

export type LoginState = { state: string; verifier: string; nonce: string; exp: number };
export function signLogin(secret: Buffer, l: Omit<LoginState, 'exp'>, nowMs = Date.now()): string {
  const data = Buffer.from(JSON.stringify({ ...l, exp: nowMs + LOGIN_MS })).toString('base64url');
  return `${data}.${sign(secret, `login:${data}`)}`;
}
export function verifyLogin(secret: Buffer, value: string | undefined, nowMs = Date.now()): LoginState | undefined {
  if (!value || value.length > 1000) return undefined;
  const [data, mac] = value.split('.');
  if (!data || !mac || !same(mac, sign(secret, `login:${data}`))) return undefined;
  try {
    const l = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as LoginState;
    return typeof l.state === 'string' && typeof l.verifier === 'string' && typeof l.nonce === 'string' && l.exp > nowMs ? l : undefined;
  } catch {
    return undefined;
  }
}

export const csrfFor = (secret: Buffer, sessionValue: string): string => sign(secret, `csrf:${sessionValue}`);
export const csrfOk = (secret: Buffer, sessionValue: string | undefined, header: unknown): boolean =>
  !!sessionValue && typeof header === 'string' && same(header, csrfFor(secret, sessionValue));
