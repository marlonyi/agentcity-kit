import path from 'node:path';
import {
  PLAN_MODEL, disablePlanMode, enablePlanMode, installModelTeam, modelTeamEnabled, planModeEnabled, uninstallModelTeam,
} from '@agent-city/adapter-claude-code';
import type { Context } from './context.js';

/**
 * `agentcity models on [--team] | off | status`.
 * on: Claude Code uses "opusplan" (Opus plans, Sonnet executes): the cheapest setup in our cost tests.
 * on --team: Opus orchestrates Sonnet/Haiku subagents (advanced; it measured as expensive or more on normal tasks).
 */
export async function modelsCmd(ctx: Context, args: string[]): Promise<number> {
  const claudeDir = path.dirname(ctx.claudeSettingsPath);
  const [sub = 'status'] = args;
  if (sub === 'on') {
    if (args.includes('--team')) {
      disablePlanMode(ctx.claudeSettingsPath, ctx.home);
      const r = installModelTeam(claudeDir, ctx.home);
      ctx.log(ctx.t('modelsOn', r.written.join(', ') || '-'));
      for (const p of r.skipped) ctx.log(ctx.t('modelsSkipped', p));
      return 0;
    }
    uninstallModelTeam(claudeDir, ctx.home);
    enablePlanMode(ctx.claudeSettingsPath, ctx.home);
    ctx.log(ctx.t('modelsPlanOn', PLAN_MODEL));
    return 0;
  }
  if (sub === 'off') {
    const removed = uninstallModelTeam(claudeDir, ctx.home);
    const plan = disablePlanMode(ctx.claudeSettingsPath, ctx.home);
    ctx.log(ctx.t('modelsOff', [...removed, ...(plan ? [ctx.claudeSettingsPath] : [])].join(', ') || '-'));
    return 0;
  }
  if (sub === 'status') {
    const mode = modelTeamEnabled(ctx.home) ? ctx.t('modeTeam') : planModeEnabled(ctx.home) ? ctx.t('modePlan') : ctx.t('stateOff');
    ctx.log(ctx.t('modelsStatus', mode));
    return 0;
  }
  ctx.log(ctx.t('usage'));
  return 1;
}
