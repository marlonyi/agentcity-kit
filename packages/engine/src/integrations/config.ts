import fs from 'node:fs';
import path from 'node:path';
import type { IntegrationConfig, IntegrationId, IntegrationStatus } from '@agent-city/spec';

export const INTEGRATION_IDS: readonly IntegrationId[] = ['github', 'slack', 'otel'];
export type IntegrationsConfig = Record<IntegrationId, IntegrationConfig>;

export const isIntegrationId = (x: string): x is IntegrationId => (INTEGRATION_IDS as readonly string[]).includes(x);

const defaults = (): IntegrationsConfig => ({ github: { enabled: false }, slack: { enabled: false }, otel: { enabled: false } });

function readJson(file: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Reads `integrations` from ~/.agentcity/config.json. Everything is off unless the user turned it on. */
export function loadIntegrations(home: string): IntegrationsConfig {
  const raw = readJson(path.join(home, 'config.json')).integrations as Record<string, unknown> | undefined;
  const out = defaults();
  if (!raw || typeof raw !== 'object') return out;
  for (const id of INTEGRATION_IDS) {
    const c = raw[id] as Partial<IntegrationConfig> | undefined;
    if (!c || typeof c !== 'object') continue;
    const target = typeof c.target === 'string' && validateTarget(id, c.target) === null ? c.target : undefined;
    out[id] = { enabled: c.enabled === true && target !== undefined, ...(target ? { target } : {}) };
  }
  return out;
}

/** Writes only the `integrations` key, preserving the rest of config.json (policies, etc.). */
export function saveIntegrations(home: string, cfg: IntegrationsConfig): void {
  const file = path.join(home, 'config.json');
  const all = readJson(file);
  all.integrations = cfg;
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(all, null, 2));
}

/** Returns an error message, or null when the target is valid for the integration. */
export function validateTarget(id: IntegrationId, target: string): string | null {
  if (id === 'github') {
    return /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(target) ? null : "github target must be 'owner/repo'";
  }
  let u: URL;
  try {
    u = new URL(target);
  } catch {
    return `${id} target must be a URL`;
  }
  if (id === 'slack') {
    return u.protocol === 'https:' && u.hostname === 'hooks.slack.com' && u.pathname.length > 1 && !u.username && !u.password
      ? null
      : 'slack target must be an https://hooks.slack.com/... incoming webhook URL';
  }
  return u.protocol === 'http:' || u.protocol === 'https:' ? null : 'otel target must be an http(s) URL';
}

/** The Slack webhook URL is a secret: only its host and first path segment are shown. */
export function maskTarget(id: IntegrationId, target: string | undefined): string | undefined {
  if (!target || id !== 'slack') return target;
  try {
    const u = new URL(target);
    const first = u.pathname.split('/').filter(Boolean)[0] ?? '';
    return `${u.protocol}//${u.host}/${first}/***`;
  } catch {
    return '***';
  }
}

export function toStatus(id: IntegrationId, c: IntegrationConfig, lastError?: string): IntegrationStatus {
  const target = maskTarget(id, c.target);
  return { id, enabled: c.enabled, configured: !!c.target, ...(target ? { target } : {}), ...(lastError ? { lastError } : {}) };
}
