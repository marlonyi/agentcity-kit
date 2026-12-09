import path from 'node:path';
import {
  PLAN_MODEL, disablePlanMode, enablePlanMode, installModelTeam, modelTeamEnabled, planModeEnabled, uninstallModelTeam,
} from '@agent-city/adapter-claude-code';
import type { Context } from './context.js';
import {
  installMultiProviderOrchestration,
  MULTI_MODEL_MATRIX,
  multiProviderOrchestrationEnabled,
  uninstallMultiProviderOrchestration,
} from './orchestration.js';

/**
 * `agentcity models on [--team] | off | status`.
 * - Claude Code: `opusplan` (default) or `--team` (Opus orchestrates, Sonnet executes, Haiku reads).
 * - Multi-provider (Antigravity, Gemini CLI, Cursor, Codex): installs 3-tier orchestration rules
 *   (Frontier orchestrates -> Balanced executes -> Fast reads/searches) and persists `~/.agentcity/orchestration.json`.
 */
export async function modelsCmd(ctx: Context, args: string[]): Promise<number> {
  const claudeDir = path.dirname(ctx.claudeSettingsPath);
  const [sub = 'status'] = args;
  if (sub === 'on') {
    const multi = installMultiProviderOrchestration(ctx);
    if (args.includes('--team')) {
      disablePlanMode(ctx.claudeSettingsPath, ctx.home);
      const r = installModelTeam(claudeDir, ctx.home);
      ctx.log(ctx.t('modelsOn', [...r.written, ...multi.written].join(', ') || '-'));
      for (const p of [...r.skipped, ...multi.skipped]) ctx.log(ctx.t('modelsSkipped', p));
      return 0;
    }
    uninstallModelTeam(claudeDir, ctx.home);
    enablePlanMode(ctx.claudeSettingsPath, ctx.home);
    ctx.log(ctx.t('modelsPlanOn', PLAN_MODEL));
    if (multi.written.length) {
      ctx.log(`Multi-model 3-tier orchestration installed: ${multi.written.join(', ')}`);
    }
    for (const p of multi.skipped) ctx.log(ctx.t('modelsSkipped', p));
    return 0;
  }
  if (sub === 'off') {
    const removed = [
      ...uninstallModelTeam(claudeDir, ctx.home),
      ...uninstallMultiProviderOrchestration(ctx),
    ];
    const plan = disablePlanMode(ctx.claudeSettingsPath, ctx.home);
    ctx.log(ctx.t('modelsOff', [...removed, ...(plan ? [ctx.claudeSettingsPath] : [])].join(', ') || '-'));
    return 0;
  }
  if (sub === 'status') {
    const mode = modelTeamEnabled(ctx.home) ? ctx.t('modeTeam') : planModeEnabled(ctx.home) ? ctx.t('modePlan') : ctx.t('stateOff');
    ctx.log(ctx.t('modelsStatus', mode));
    if (multiProviderOrchestrationEnabled(ctx.home)) {
      for (const row of MULTI_MODEL_MATRIX) {
        ctx.log(`  ${row.provider}: ${row.orchestrator} -> ${row.executor} -> ${row.reader}`);
      }
    }
    return 0;
  }
  ctx.log(ctx.t('usage'));
  return 1;
}
