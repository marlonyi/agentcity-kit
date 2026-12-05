import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { engineUrl } from '@agent-city/spec';
import { isValidHandle, parseInvite, type PeerStatus, type TeamPeer } from '@agent-city/engine';
import type { Context } from './context.js';

/** Team city settings in ~/.agentcity/config.json (`team.peers`). The file holds invite tokens: owner-only. */
type Config = Record<string, unknown> & { team?: { peers?: TeamPeer[] } };

const cfgPath = (ctx: Context): string => path.join(ctx.home, 'config.json');

function readConfig(ctx: Context): Config {
  try { return JSON.parse(fs.readFileSync(cfgPath(ctx), 'utf8')) as Config; } catch { return {}; }
}
function writeConfig(ctx: Context, cfg: Config): void {
  fs.mkdirSync(ctx.home, { recursive: true });
  fs.writeFileSync(cfgPath(ctx), JSON.stringify(cfg, null, 2) + '\n', { mode: 0o600 });
  // `mode` only applies when the file is created: tighten an existing config too (no effect on Windows ACLs).
  try { fs.chmodSync(cfgPath(ctx), 0o600); } catch { /* best effort */ }
}

export function teamPeers(ctx: Context): TeamPeer[] {
  const list = readConfig(ctx).team?.peers;
  return Array.isArray(list) ? list.filter((p) => p && isValidHandle(p.handle) && parseInvite(`${p.url}/#t=${p.token}&h=${p.handle}`)) : [];
}

/** Default name shown to teammates: the OS user name, reduced to safe characters. */
export function defaultHandle(): string {
  let name = 'teammate';
  try { name = os.userInfo().username; } catch { /* no user info */ }
  const safe = name.normalize('NFKD').replace(/[^\p{L}\p{N}_.-]/gu, '').slice(0, 40);
  return safe && isValidHandle(safe) ? safe : 'teammate';
}

export async function teamCmd(ctx: Context, args: string[]): Promise<number> {
  const [sub, arg] = args;
  const cfg = readConfig(ctx);
  const peers = teamPeers(ctx);

  if (sub === 'add') {
    const peer = arg ? parseInvite(arg) : null;
    if (!peer) { ctx.error(ctx.t('teamBadInvite')); return 1; }
    const next = [...peers.filter((p) => p.handle !== peer.handle), peer];
    writeConfig(ctx, { ...cfg, team: { ...(cfg.team ?? {}), peers: next } });
    ctx.log(ctx.t('teamAdded', peer.handle, peer.url));
    ctx.log(ctx.t('teamRestartHint'));
    return 0;
  }
  if (sub === 'rm') {
    if (!arg || !peers.some((p) => p.handle === arg)) { ctx.error(ctx.t('teamUnknown', arg ?? '')); return 1; }
    writeConfig(ctx, { ...cfg, team: { ...(cfg.team ?? {}), peers: peers.filter((p) => p.handle !== arg) } });
    ctx.log(ctx.t('teamRemoved', arg));
    ctx.log(ctx.t('teamRestartHint'));
    return 0;
  }
  if (sub === undefined || sub === 'list') {
    if (!peers.length) ctx.log(ctx.t('teamNone'));
    // Live state from the running engine, when there is one.
    type TeamState = { peers: PeerStatus[]; sharing: { handle: string; port: number } | null };
    let state: TeamState = { peers: [], sharing: null };
    try {
      const r = await ctx.fetch(engineUrl(ctx.port) + '/team', { signal: AbortSignal.timeout(2000) });
      if (r.ok) state = (await r.json()) as TeamState;
    } catch { /* engine not running */ }
    const label = { connecting: 'peer_connecting', live: 'peer_live', offline: 'peer_offline', unauthorized: 'peer_unauthorized' } as const;
    for (const p of peers) {
      const st = state.peers.find((l) => l.handle === p.handle);
      ctx.log(`  ${p.handle}  ${p.url}  ${ctx.t(st ? label[st.state] : 'peer_stopped')}`);
    }
    ctx.log(state.sharing ? ctx.t('teamSharingOn', state.sharing.handle, state.sharing.port) : ctx.t('teamSharingOff'));
    return 0;
  }
  ctx.error(ctx.t('missingArg', 'team add <link> | list | rm <name>'));
  return 1;
}
