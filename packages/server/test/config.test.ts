import { afterEach, describe, expect, it } from 'vitest';
import { serverOptionsFromEnv } from '../src/index.js';
import { ANA, bootServer, deviceFor, type Env } from './helpers.js';

let env: Env | undefined;
afterEach(async () => { await env?.close(); env = undefined; });

describe('serverOptionsFromEnv', () => {
  it('lists what is missing', () => {
    expect(serverOptionsFromEnv({}).missing).toEqual(['AGENTCITY_PUBLIC_URL', 'AGENTCITY_OIDC_ISSUER', 'AGENTCITY_OIDC_CLIENT_ID', 'AGENTCITY_ADMIN_EMAILS']);
  });
  it('reports invalid values instead of falling back to defaults', () => {
    const base = {
      AGENTCITY_PUBLIC_URL: 'https://agentcity.example.com', AGENTCITY_OIDC_ISSUER: 'https://accounts.google.com',
      AGENTCITY_OIDC_CLIENT_ID: 'id', AGENTCITY_ADMIN_EMAILS: 'ana@example.com', AGENTCITY_ALLOWED_DOMAINS: 'example.com',
    };
    const bad = (over: Record<string, string>) => serverOptionsFromEnv({ ...base, ...over }).invalid.join(' | ');
    expect(bad({ AGENTCITY_SERVER_PORT: 'abc' })).toMatch(/PORT/);
    expect(bad({ AGENTCITY_SERVER_PORT: '' })).toMatch(/PORT/);
    expect(bad({ AGENTCITY_ADMIN_EMAILS: 'ana' })).toMatch(/ADMIN_EMAILS/);
    expect(bad({ AGENTCITY_OIDC_ISSUER: 'http://idp.example.com' })).toMatch(/ISSUER/);
    expect(bad({ AGENTCITY_PUBLIC_URL: 'http://agentcity.example.com' })).toMatch(/PUBLIC_URL/);
    expect(bad({ AGENTCITY_ALLOWED_DOMAINS: '' })).toMatch(/ALLOW_ANY_DOMAIN/);
    expect(serverOptionsFromEnv({ ...base, AGENTCITY_ADMIN_EMAILS: 'Ana@Example.com' }).options?.adminEmails).toEqual(['ana@example.com']);
  });

  it('reads every setting', () => {
    const { options } = serverOptionsFromEnv({
      AGENTCITY_PUBLIC_URL: 'https://agentcity.example.com', AGENTCITY_OIDC_ISSUER: 'https://accounts.google.com',
      AGENTCITY_OIDC_CLIENT_ID: 'id', AGENTCITY_OIDC_CLIENT_SECRET: 's', AGENTCITY_ADMIN_EMAILS: 'ana@example.com, beto@example.com',
      AGENTCITY_ALLOWED_DOMAINS: 'example.com', AGENTCITY_SERVER_DATA: '/data', AGENTCITY_SERVER_PORT: '9000',
    });
    expect(options).toMatchObject({
      publicUrl: 'https://agentcity.example.com', dataDir: '/data', port: 9000,
      oidc: { issuer: 'https://accounts.google.com', clientId: 'id', clientSecret: 's' },
      adminEmails: ['ana@example.com', 'beto@example.com'], allowedDomains: ['example.com'], allowAnyDomain: false,
    });
  });
});

describe('GET /api/whoami', () => {
  it('answers the handle for a device token, 401 otherwise', async () => {
    env = await bootServer();
    const ana = await deviceFor(env, ANA);
    const r = await fetch(`${env.base}/api/whoami`, { headers: { authorization: `Bearer ${ana.token}` } });
    expect(await r.json()).toMatchObject({ handle: 'ana', protocol: '0.1' });
    expect((await fetch(`${env.base}/api/whoami`, { headers: { authorization: 'Bearer acs_nope' } })).status).toBe(401);
  });
});
