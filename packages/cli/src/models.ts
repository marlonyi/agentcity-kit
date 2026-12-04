import path from 'node:path';
import { installModelTeam, modelTeamEnabled, uninstallModelTeam } from '@agentcity/adapter-claude-code';
import type { Context } from './context.js';

/** `agentcity models on|off|status`: Opus orchestrates, Sonnet works, Haiku reads (Claude Code subagents, opt-in). */
export async function modelsCmd(ctx: Context, args: string[]): Promise<number> {
  const claudeDir = path.dirname(ctx.claudeSettingsPath);
  const [sub = 'status'] = args;
  if (sub === 'on') {
    const r = installModelTeam(claudeDir, ctx.home);
    ctx.log(ctx.t('modelsOn', r.written.join(', ') || '-'));
    for (const p of r.skipped) ctx.log(ctx.t('modelsSkipped', p));
    return 0;
  }
  if (sub === 'off') {
    ctx.log(ctx.t('modelsOff', uninstallModelTeam(claudeDir, ctx.home).join(', ') || '-'));
    return 0;
  }
  if (sub === 'status') {
    ctx.log(ctx.t('modelsStatus', ctx.t(modelTeamEnabled(ctx.home) ? 'stateOn' : 'stateOff')));
    return 0;
  }
  ctx.log(ctx.t('usage'));
  return 1;
}
