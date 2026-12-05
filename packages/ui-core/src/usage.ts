import type { AgentUsage, SessionUsage } from '@agent-city/spec';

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

/**
 * USD per million tokens by tier. Estimates from public list prices; real bills depend on plan and model version.
 * Cache writes cost 1.25x input and cache reads 0.1x input (Anthropic's prompt caching rates).
 */
export type TierPrice = { input: number; output: number };
export const DEFAULT_PRICES: Record<AgentUsage['tier'], TierPrice> = {
  opus: { input: 5, output: 25 },
  sonnet: { input: 3, output: 15 },
  haiku: { input: 1, output: 5 },
  other: { input: 3, output: 15 },
};

/** Cost in USD of an agent's tokens at a given tier's prices. */
export function costAt(u: Pick<AgentUsage, 'input' | 'output' | 'cacheWrite' | 'cacheRead'>, p: TierPrice): number {
  return (u.input * p.input + u.cacheWrite * p.input * 1.25 + u.cacheRead * p.input * 0.1 + u.output * p.output) / 1_000_000;
}

export type Savings = {
  /** What the session cost with the models that actually ran. */
  actualUsd: number;
  /** The same tokens priced as if every agent had been Opus. */
  allOpusUsd: number;
  savedUsd: number;
  /** 0..100; 0 when everything already ran on Opus. */
  savedPct: number;
  /** Share of tokens that did not run on Opus, 0..100. */
  delegatedPct: number;
};

/**
 * Savings of one or more sessions. An estimate: it assumes Sonnet/Haiku used the same tokens Opus would have
 * (in practice similar; Opus sometimes uses fewer). It never claims savings when nothing was delegated.
 */
export function savings(usages: (SessionUsage | undefined)[], prices = DEFAULT_PRICES): Savings {
  let actualUsd = 0; let allOpusUsd = 0; let total = 0; let delegated = 0;
  for (const u of usages) {
    for (const a of u?.agents ?? []) {
      actualUsd += costAt(a, prices[a.tier]);
      allOpusUsd += costAt(a, prices.opus);
      total += a.tokens;
      if (a.tier !== 'opus') delegated += a.tokens;
    }
  }
  const savedUsd = Math.max(0, allOpusUsd - actualUsd);
  return {
    actualUsd, allOpusUsd, savedUsd,
    savedPct: allOpusUsd > 0 ? Math.round((savedUsd / allOpusUsd) * 100) : 0,
    delegatedPct: total > 0 ? Math.round((delegated / total) * 100) : 0,
  };
}
