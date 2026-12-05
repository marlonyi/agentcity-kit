import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { engineUrl } from '@agent-city/spec';
import { SLACK_CHANNEL_RE, SLACK_USER_RE, validateSlackOptions } from '@agent-city/engine';
import type { Context } from './context.js';
import type { Flags } from './commands.js';

/**
 * Slack approvals settings. Channel and approvers live in ~/.agentcity/config.json (`slackApprovals`);
 * tokens ONLY in the environment (AGENTCITY_SLACK_APP_TOKEN, AGENTCITY_SLACK_BOT_TOKEN), never on disk.
 */
export type SlackSettings = { channel: string; approvers: string[] };
export const SLACK_APP_ENV = 'AGENTCITY_SLACK_APP_TOKEN';
export const SLACK_BOT_ENV = 'AGENTCITY_SLACK_BOT_TOKEN';

const cfgPath = (ctx: Context): string => path.join(ctx.home, 'config.json');
function readConfig(ctx: Context): Record<string, unknown> {
  try { return JSON.parse(fs.readFileSync(cfgPath(ctx), 'utf8')) as Record<string, unknown>; } catch { return {}; }
}
function writeConfig(ctx: Context, cfg: Record<string, unknown>): void {
  fs.mkdirSync(ctx.home, { recursive: true });
  // config.json may hold device and invite tokens: always owner-only
  fs.writeFileSync(cfgPath(ctx), JSON.stringify(cfg, null, 2) + '\n', { mode: 0o600 });
  try { fs.chmodSync(cfgPath(ctx), 0o600); } catch { /* best effort (no effect on Windows ACLs) */ }
}

export function slackSettings(ctx: Context): SlackSettings | null {
  const s = readConfig(ctx).slackApprovals as Partial<SlackSettings> | undefined;
  if (!s || typeof s.channel !== 'string' || !Array.isArray(s.approvers)) return null;
  const approvers = s.approvers.filter((u): u is string => typeof u === 'string');
  return approvers.length ? { channel: s.channel, approvers } : null;
}

/** Options for startEngine, or a reason why Slack stays off this time. */
export function slackForStart(ctx: Context, env: NodeJS.ProcessEnv = process.env):
  { options?: SlackSettings & { appToken: string; botToken: string }; warning?: string } {
  const s = slackSettings(ctx);
  if (!s) return {};
  const appToken = env[SLACK_APP_ENV]?.trim();
  const botToken = env[SLACK_BOT_ENV]?.trim();
  if (!appToken || !botToken) return { warning: ctx.t('slackNoTokens', SLACK_APP_ENV, SLACK_BOT_ENV) };
  const options = { ...s, appToken, botToken };
  const bad = validateSlackOptions(options);
  if (bad) return { warning: ctx.t('slackInvalid', bad) };
  return { options };
}

const list = (f: Flags, k: string): string[] =>
  f[k] === undefined ? [] : ([] as unknown[]).concat(f[k]).filter((x): x is string => typeof x === 'string').flatMap((x) => x.split(',')).map((x) => x.trim()).filter(Boolean);

export async function slackCmd(ctx: Context, args: string[], f: Flags): Promise<number> {
  const [sub] = args;
  const cfg = readConfig(ctx);
  if (sub === 'setup') {
    const channel = typeof f.channel === 'string' ? f.channel.trim() : '';
    const approvers = list(f, 'approver');
    if (!SLACK_CHANNEL_RE.test(channel)) { ctx.error(ctx.t('slackBadChannel')); return 1; }
    if (!approvers.length || !approvers.every((u) => SLACK_USER_RE.test(u))) { ctx.error(ctx.t('slackBadApprover')); return 1; }
    writeConfig(ctx, { ...cfg, slackApprovals: { channel, approvers } });
    ctx.log(ctx.t('slackSaved', channel, approvers.join(', ')));
    ctx.log(ctx.t('slackTokensHint', SLACK_APP_ENV, SLACK_BOT_ENV));
    return 0;
  }
  if (sub === 'off') {
    const { slackApprovals: _drop, ...rest } = cfg;
    void _drop;
    writeConfig(ctx, rest);
    ctx.log(ctx.t('slackOff'));
    return 0;
  }
  if (sub === undefined || sub === 'status') {
    const s = slackSettings(ctx);
    if (!s) { ctx.log(ctx.t('slackNotConfigured')); return 0; }
    ctx.log(ctx.t('slackSaved', s.channel, s.approvers.join(', ')));
    try {
      const r = await ctx.fetch(engineUrl(ctx.port) + '/slack', { signal: AbortSignal.timeout(2000) });
      const st = (await r.json()) as { enabled: boolean; state?: string; error?: string };
      ctx.log(st.enabled ? ctx.t('slackState', st.state ?? '?', st.error ?? '') : ctx.t('slackEngineOff'));
    } catch {
      ctx.log(ctx.t('slackEngineOff'));
    }
    return 0;
  }
  ctx.error(ctx.t('missingArg', 'slack setup --channel C… --approver U… | status | off'));
  return 1;
}
