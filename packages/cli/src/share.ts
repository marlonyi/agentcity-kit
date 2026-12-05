import { engineUrl, type IntegrationId, type IntegrationStatus } from '@agent-city/spec';
import { withEngine, type Flags } from './commands.js';
import type { Context } from './context.js';
import type { Key } from './i18n.js';

const IDS: readonly IntegrationId[] = ['github', 'slack', 'otel'];
const isId = (x: string | undefined): x is IntegrationId => !!x && (IDS as readonly string[]).includes(x);
const flag = (f: Flags, k: string): string | undefined => {
  const v = f[k];
  return typeof v === 'string' ? v : Array.isArray(v) ? v.at(-1) : undefined;
};

async function call<T>(ctx: Context, p: string, method: string, body?: unknown, timeoutMs = 5000): Promise<T> {
  const res = await ctx.fetch(engineUrl(ctx.port) + p, {
    method,
    headers: { 'content-type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data;
}

const DISCLOSURE: Record<IntegrationId, Key> = { github: 'dataGithub', slack: 'dataSlack', otel: 'dataOtel' };

/** agentcity integrations list | enable <id> --target <x> | disable <id> */
export const integrationsCmd = (ctx: Context, args: string[], f: Flags): Promise<number> => withEngine(ctx, async () => {
  const [sub, id] = args;
  if (sub === 'enable' || sub === 'disable') {
    if (!isId(id)) throw new Error(ctx.t('missingArg', 'github|slack|otel'));
    const target = flag(f, 'target');
    if (sub === 'enable') {
      ctx.log(ctx.t('dataLeaves', id));
      ctx.log('  ' + ctx.t(DISCLOSURE[id]));
    }
    const s = await call<IntegrationStatus>(ctx, `/integrations/${id}`, 'PUT', { enabled: sub === 'enable', ...(target ? { target } : {}) });
    ctx.log(ctx.t(s.enabled ? 'integrationOn' : 'integrationOff', id));
    return;
  }
  const list = await call<IntegrationStatus[]>(ctx, '/integrations', 'GET');
  for (const s of list) {
    const state = s.enabled ? ctx.t('on') : ctx.t('off');
    ctx.log(`  ${s.id.padEnd(7)} ${state.padEnd(4)} ${s.target ?? ''}${s.lastError ? `  (${s.lastError})` : ''}`);
  }
});

/** agentcity share github <sessionId> --pr <n> */
export const share = (ctx: Context, args: string[], f: Flags): Promise<number> => withEngine(ctx, async () => {
  const [where, sessionId] = args;
  if (where !== 'github') throw new Error(ctx.t('missingArg', 'github'));
  if (!sessionId) throw new Error(ctx.t('missingArg', 'sessionId'));
  const pr = Number(flag(f, 'pr'));
  if (!Number.isInteger(pr) || pr <= 0) throw new Error(ctx.t('missingArg', '--pr <n>'));
  const r = await call<{ url?: string }>(ctx, `/sessions/${encodeURIComponent(sessionId)}/share/github`, 'POST', { pr }, 15_000);
  ctx.log(ctx.t('shared', r.url ?? `#${pr}`));
});

/** agentcity export otel <sessionId> [--endpoint url] */
export const exportCmd = (ctx: Context, args: string[], f: Flags): Promise<number> => withEngine(ctx, async () => {
  const [what, sessionId] = args;
  if (what !== 'otel') throw new Error(ctx.t('missingArg', 'otel'));
  if (!sessionId) throw new Error(ctx.t('missingArg', 'sessionId'));
  const endpoint = flag(f, 'endpoint');
  const r = await call<{ spans: number }>(ctx, `/sessions/${encodeURIComponent(sessionId)}/export/otel`, 'POST', endpoint ? { endpoint } : {}, 15_000);
  ctx.log(ctx.t('exported', r.spans));
});
