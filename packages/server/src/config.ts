import os from 'node:os';
import path from 'node:path';
import type { ServerOptions } from './server.js';
import { checkPublicUrl } from './server.js';

/**
 * Server configuration from environment variables (the usual way in Docker):
 *   AGENTCITY_PUBLIC_URL        https://agentcity.example.com   (required)
 *   AGENTCITY_OIDC_ISSUER       https://accounts.google.com     (required)
 *   AGENTCITY_OIDC_CLIENT_ID    / AGENTCITY_OIDC_CLIENT_SECRET   (required / usually required)
 *   AGENTCITY_ADMIN_EMAILS      ana@example.com,beto@example.com (required)
 *   AGENTCITY_ALLOWED_DOMAINS   example.com                      (or AGENTCITY_ALLOW_ANY_DOMAIN=1)
 *   AGENTCITY_SERVER_DATA       data directory (default ~/.agentcity/server; /data in Docker)
 *   AGENTCITY_SERVER_PORT / AGENTCITY_SERVER_HOST                (default 8443 / auto)
 * Invalid values are reported, never silently replaced by defaults.
 */
export function serverOptionsFromEnv(env: NodeJS.ProcessEnv): { options?: ServerOptions; missing: string[]; invalid: string[] } {
  const list = (v: string | undefined): string[] => (v ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const required = ['AGENTCITY_PUBLIC_URL', 'AGENTCITY_OIDC_ISSUER', 'AGENTCITY_OIDC_CLIENT_ID', 'AGENTCITY_ADMIN_EMAILS'];
  const missing = required.filter((k) => !env[k]?.trim());
  const invalid: string[] = [];

  const publicUrl = env.AGENTCITY_PUBLIC_URL?.trim() ?? '';
  if (publicUrl) { const bad = checkPublicUrl(publicUrl); if (bad) invalid.push(`AGENTCITY_PUBLIC_URL: ${bad}`); }
  const issuer = env.AGENTCITY_OIDC_ISSUER?.trim() ?? '';
  if (issuer) {
    try { if (new URL(issuer).protocol !== 'https:') invalid.push('AGENTCITY_OIDC_ISSUER must be https://'); } catch { invalid.push('AGENTCITY_OIDC_ISSUER must be a URL'); }
  }
  const admins = list(env.AGENTCITY_ADMIN_EMAILS).map((e) => e.toLowerCase());
  if (admins.some((e) => !/^[^@\s]+@[^@\s]+$/.test(e))) invalid.push('AGENTCITY_ADMIN_EMAILS must be e-mail addresses');
  const domains = list(env.AGENTCITY_ALLOWED_DOMAINS).map((d) => d.toLowerCase());
  if (domains.some((d) => !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d))) invalid.push('AGENTCITY_ALLOWED_DOMAINS must be domains like example.com');
  const anyDomain = env.AGENTCITY_ALLOW_ANY_DOMAIN === '1';
  if (!domains.length && !anyDomain) invalid.push('set AGENTCITY_ALLOWED_DOMAINS (or, deliberately, AGENTCITY_ALLOW_ANY_DOMAIN=1)');
  let port = 8443;
  if (env.AGENTCITY_SERVER_PORT !== undefined) {
    port = Number(env.AGENTCITY_SERVER_PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) invalid.push('AGENTCITY_SERVER_PORT must be a number from 1 to 65535');
  }
  if (missing.length || invalid.length) return { missing, invalid };

  const options: ServerOptions = {
    publicUrl,
    dataDir: env.AGENTCITY_SERVER_DATA?.trim() || path.join(os.homedir(), '.agentcity', 'server'),
    port,
    ...(env.AGENTCITY_SERVER_HOST?.trim() ? { host: env.AGENTCITY_SERVER_HOST.trim() } : {}),
    oidc: {
      issuer,
      clientId: env.AGENTCITY_OIDC_CLIENT_ID!.trim(),
      ...(env.AGENTCITY_OIDC_CLIENT_SECRET?.trim() ? { clientSecret: env.AGENTCITY_OIDC_CLIENT_SECRET.trim() } : {}),
    },
    adminEmails: admins,
    allowedDomains: domains,
    allowAnyDomain: anyDomain,
  };
  return { options, missing: [], invalid: [] };
}
