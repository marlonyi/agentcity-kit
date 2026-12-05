import type { AgentUsage, SessionUsage } from '@agentcity/spec';

/** 950 -> "950", 12_345 -> "12.3k", 2_500_000 -> "2.5M". */
export function formatTokens(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0';
  if (n < 1000) return String(Math.round(n));
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, '')}k`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}

export const TIER_LABEL: Record<AgentUsage['tier'], string> = { opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku', other: 'Otro' };
export const TIER_ORDER: AgentUsage['tier'][] = ['opus', 'sonnet', 'haiku', 'other'];

/** Usage of one agent of the session (hook agent ids match the subagent transcript names). */
export function agentUsage(usage: SessionUsage | undefined, agentId: string): AgentUsage | undefined {
  return usage?.agents.find((a) => a.agentId === agentId);
}

/** "Opus 120k · Sonnet 330k · Haiku 55k" (tiers with tokens only). */
export function tierSummary(usage: SessionUsage | undefined): string {
  if (!usage) return '';
  return TIER_ORDER.filter((t) => (usage.byTier[t] ?? 0) > 0).map((t) => `${TIER_LABEL[t]} ${formatTokens(usage.byTier[t]!)}`).join(' · ');
}
