import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { engineUrl } from '@agent-city/spec';
import { checkSyncUrl } from '@agent-city/engine';
import type { Context } from './context.js';
import type { Flags } from './commands.js';

/**
 * Team server membership: `sync join <url> --token <t>` saves `sync: { url, token }` in ~/.agentcity/config.json
 * (owner-only). Nothing leaves the PC until a person runs `sync join` (principle 1).
 */
export type SyncSettings = { url: string; token: string };

const cfgPath = (ctx: Context): string => path.join(ctx.home, 'config.json');
function readConfig(ctx: Context): Record<string, unknown> {
  try { return JSON.parse(fs.readFileSync(cfgPath(ctx), 'utf8')) as Record<string, unknown>; } catch { return {}; }
}
function writeConfig(ctx: Context, cfg: Record<string, unknown>): void {
  fs.mkdirSync(ctx.home, { recursive: true });
  fs.writeFileSync(cfgPath(ctx), JSON.stringify(cfg, null, 2) + '\n', { mode: 0o600 });
  try { fs.chmodSync(cfgPath(ctx), 0o600); } catch { /* best effort (no effect on Windows ACLs) */ }
}

export function syncSettings(ctx: Context): SyncSettings | null {
  const s = readConfig(ctx).sync as Partial<SyncSettings> | undefined;
  return s && typeof s.url === 'string' && typeof s.token === 'string' && !checkSyncUrl(s.url) ? { url: s.url, token: s.token } : null;
}

export async function syncCmd(ctx: Context, args: string[], f: Flags): Promise<number> {
  const [sub, rawUrl] = args;
  const cfg = readConfig(ctx);
  if (sub === 'join') {
    // Preferred: AGENTCITY_SYNC_TOKEN, so the token never lands in the shell history or the process list.
    const token = (typeof f.token === 'string' ? f.token : process.env.AGENTCITY_SYNC_TOKEN ?? '').trim();
    if (!rawUrl || !token) { ctx.error(ctx.t('missingArg', 'sync join <url> (AGENTCITY_SYNC_TOKEN=… or --token …)')); return 1; }
    const bad = checkSyncUrl(rawUrl);
    if (bad) { ctx.error(ctx.t('syncBadUrl', bad)); return 1; }
    const url = new URL(rawUrl).origin;
    let who: { handle?: string; name?: string };
    try {
      const r = await ctx.fetch(`${url}/api/whoami`, {
        headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000), redirect: 'error', // never carry the token elsewhere
      });
      if (r.status === 401) { ctx.error(ctx.t('syncBadToken')); return 1; }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      who = (await r.json()) as typeof who;
    } catch (e) {
      ctx.error(ctx.t('syncUnreachable', url, (e as Error).message.split(token).join('***')));
      return 1;
    }
    // printed in the terminal: only safe characters from what the server says
    const handle = typeof who.handle === 'string' && /^[\p{L}\p{N}_.-]{1,40}$/u.test(who.handle) ? who.handle : '?';
    writeConfig(ctx, { ...cfg, sync: { url, token } });
    ctx.log(ctx.t('syncJoined', url, handle));
    ctx.log(ctx.t('syncShares'));
    ctx.log(ctx.t('teamRestartHint'));
    return 0;
  }
  if (sub === 'leave') {
    const { sync: _drop, ...rest } = cfg;
    void _drop;
    writeConfig(ctx, rest);
    ctx.log(ctx.t('syncLeft'));
    ctx.log(ctx.t('teamRestartHint'));
    return 0;
  }
  if (sub === undefined || sub === 'status') {
    const s = syncSettings(ctx);
    if (!s) { ctx.log(ctx.t('syncNone')); return 0; }
    ctx.log(ctx.t('syncConfigured', s.url));
    try {
      const r = await ctx.fetch(engineUrl(ctx.port) + '/sync', { signal: AbortSignal.timeout(2000) });
      const st = (await r.json()) as { enabled: boolean; state?: string; sent?: number; dropped?: number; error?: string };
      ctx.log(st.enabled ? ctx.t('syncState', st.state ?? '?', st.sent ?? 0, st.dropped ?? 0, st.error ?? '') : ctx.t('slackEngineOff'));
    } catch {
      ctx.log(ctx.t('slackEngineOff'));
    }
    return 0;
  }
  ctx.error(ctx.t('missingArg', 'sync join <url> --token <t> | status | leave'));
  return 1;
}

/** `agentcity server start`: runs the self-hosted team server (package @agent-city/server, installed separately). */
export async function serverCmd(ctx: Context, args: string[]): Promise<number> {
  if (args[0] !== 'start') { ctx.error(ctx.t('missingArg', 'server start')); return 1; }
  let mod: {
    serverOptionsFromEnv: (env: NodeJS.ProcessEnv) => { options?: unknown; missing: string[]; invalid: string[] };
    startTeamServer: (o: never) => Promise<{ port: number; url: string; close(): Promise<void> }>;
  };
  try {
    const spec = '@agent-city/server';
    mod = (await import(spec)) as typeof mod;
  } catch (e) {
    const err = e as { code?: string; message?: string };
    const msg = String(err.message);
    // Node: ERR_MODULE_NOT_FOUND; bundlers/test runners word it differently ("Failed to load url", "Cannot find")
    const notInstalled = msg.includes('@agent-city/server') && (err.code === 'ERR_MODULE_NOT_FOUND' || /Cannot find|Failed to load/i.test(msg));
    ctx.error(notInstalled ? ctx.t('serverMissing') : ctx.t('serverFailed', String(err.message)));
    return 1;
  }
  const { options, missing, invalid } = mod.serverOptionsFromEnv(process.env);
  if (!options) { ctx.error(ctx.t('serverConfig', [...missing, ...invalid].join('; '))); return 1; }
  try {
    const s = await mod.startTeamServer(options as never);
    ctx.log(ctx.t('serverStarted', s.port, s.url));
    ctx.log(ctx.t('stopHint'));
    await new Promise<void>((resolve) => {
      const stop = (): void => { void s.close().finally(resolve); };
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    });
    return 0;
  } catch (e) {
    ctx.error(ctx.t('serverFailed', (e as Error).message));
    return 1;
  }
}
