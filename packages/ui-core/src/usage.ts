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

export type ModelProvider = 'anthropic' | 'openai' | 'google' | 'other';
export type ModelBand = 'frontier' | 'balanced' | 'fast';

export const PROVIDER_LABEL: Record<ModelProvider, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  google: 'Google Gemini',
  other: 'Other',
};

/** Usage of one agent of the session (hook agent ids match the subagent transcript names). */
export function agentUsage(usage: SessionUsage | undefined, agentId: string): AgentUsage | undefined {
  return usage?.agents.find((a) => a.agentId === agentId);
}

/** "Opus 120k · Sonnet 330k · Haiku 55k" (tiers with tokens only). */
export function tierSummary(usage: SessionUsage | undefined): string {
  if (!usage) return '';
  return TIER_ORDER.filter((t) => (usage.byTier[t] ?? 0) > 0).map((t) => `${TIER_LABEL[t]} ${formatTokens(usage.byTier[t]!)}`).join(' · ');
}

/** Provider-aware summary by real classified model label, e.g. "Gemini 4 Neon 1.8M · Gemini 4 Hydrogen 42k". */
export function modelSummary(usage: SessionUsage | undefined): string {
  if (!usage) return '';
  const byModel = new Map<string, number>();
  for (const a of usage.agents) {
    if (a.tokens <= 0) continue;
    const label = classifyModel(a.model, a.tier).label;
    byModel.set(label, (byModel.get(label) ?? 0) + a.tokens);
  }
  if (byModel.size === 0) return tierSummary(usage);
  return [...byModel.entries()].map(([label, n]) => `${label} ${formatTokens(n)}`).join(' · ');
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

export type ModelProfile = {
  provider: ModelProvider;
  band: ModelBand;
  label: string;
  price: TierPrice;
  /** Frontier baseline of the same provider used to compute delegation savings. */
  frontierPrice: TierPrice;
};

const ANTHROPIC_LEGACY_FRONTIER: TierPrice = DEFAULT_PRICES.opus;
const ANTHROPIC_5_FRONTIER: TierPrice = { input: 4, output: 20 };
const OPENAI_6_FRONTIER: TierPrice = { input: 8, output: 40 };
const OPENAI_LEGACY_FRONTIER: TierPrice = { input: 2.5, output: 10 };
const GOOGLE_4_FRONTIER: TierPrice = { input: 4, output: 20 };
const GOOGLE_3_FRONTIER: TierPrice = { input: 2, output: 12 };
const GOOGLE_25_FRONTIER: TierPrice = { input: 1.25, output: 10 };

type ModelRule = { re: RegExp; profile: ModelProfile };

const MODEL_RULES: ModelRule[] = [
  // Anthropic — Current 5.x lineup (Dec 2026)
  { re: /fable/i, profile: { provider: 'anthropic', band: 'frontier', label: 'Fable 5.2', price: { input: 8, output: 40 }, frontierPrice: { input: 8, output: 40 } } },
  { re: /opus-5/i, profile: { provider: 'anthropic', band: 'frontier', label: 'Opus 5.5', price: ANTHROPIC_5_FRONTIER, frontierPrice: ANTHROPIC_5_FRONTIER } },
  { re: /sonnet-5/i, profile: { provider: 'anthropic', band: 'balanced', label: 'Sonnet 5.5', price: { input: 2, output: 10 }, frontierPrice: ANTHROPIC_5_FRONTIER } },
  { re: /haiku-5/i, profile: { provider: 'anthropic', band: 'fast', label: 'Haiku 5.5', price: { input: 0.1, output: 0.5 }, frontierPrice: ANTHROPIC_5_FRONTIER } },
  // Anthropic — Legacy 4.x / generic tier names
  { re: /opus/i, profile: { provider: 'anthropic', band: 'frontier', label: 'Opus', price: DEFAULT_PRICES.opus, frontierPrice: ANTHROPIC_LEGACY_FRONTIER } },
  { re: /sonnet/i, profile: { provider: 'anthropic', band: 'balanced', label: 'Sonnet', price: DEFAULT_PRICES.sonnet, frontierPrice: ANTHROPIC_LEGACY_FRONTIER } },
  { re: /haiku/i, profile: { provider: 'anthropic', band: 'fast', label: 'Haiku', price: DEFAULT_PRICES.haiku, frontierPrice: ANTHROPIC_LEGACY_FRONTIER } },

  // OpenAI — Current GPT-6 lineup (Dec 2026)
  { re: /gpt-6.*astra/i, profile: { provider: 'openai', band: 'frontier', label: 'GPT-6.2 Astra', price: OPENAI_6_FRONTIER, frontierPrice: OPENAI_6_FRONTIER } },
  { re: /gpt-6.*sol/i, profile: { provider: 'openai', band: 'balanced', label: 'GPT-6.2 Sol', price: { input: 2, output: 10 }, frontierPrice: OPENAI_6_FRONTIER } },
  { re: /gpt-6.*terra/i, profile: { provider: 'openai', band: 'fast', label: 'GPT-6.1 Terra', price: { input: 1, output: 5 }, frontierPrice: OPENAI_6_FRONTIER } },
  { re: /gpt-6.*luna/i, profile: { provider: 'openai', band: 'fast', label: 'GPT-6 Luna', price: { input: 0.1, output: 0.5 }, frontierPrice: OPENAI_6_FRONTIER } },
  // OpenAI — Legacy GPT-5 / GPT-4o / o-series
  { re: /gpt-5-(mini|nano)/i, profile: { provider: 'openai', band: 'fast', label: 'GPT-5 mini', price: { input: 0.25, output: 2 }, frontierPrice: OPENAI_LEGACY_FRONTIER } },
  { re: /gpt-5|codex/i, profile: { provider: 'openai', band: 'frontier', label: 'GPT-5', price: { input: 1.25, output: 10 }, frontierPrice: { input: 1.25, output: 10 } } },
  { re: /o[134]-mini/i, profile: { provider: 'openai', band: 'fast', label: 'o-mini', price: { input: 1.1, output: 4.4 }, frontierPrice: OPENAI_6_FRONTIER } },
  { re: /\bo[13]\b|^o[13]-/i, profile: { provider: 'openai', band: 'frontier', label: 'o3', price: { input: 10, output: 40 }, frontierPrice: { input: 10, output: 40 } } },
  { re: /gpt-4o-mini/i, profile: { provider: 'openai', band: 'fast', label: 'GPT-4o mini', price: { input: 0.15, output: 0.6 }, frontierPrice: OPENAI_LEGACY_FRONTIER } },
  { re: /gpt-4\.1-mini/i, profile: { provider: 'openai', band: 'fast', label: 'GPT-4.1 mini', price: { input: 0.4, output: 1.6 }, frontierPrice: OPENAI_LEGACY_FRONTIER } },
  { re: /gpt-4\.1/i, profile: { provider: 'openai', band: 'balanced', label: 'GPT-4.1', price: { input: 2, output: 8 }, frontierPrice: OPENAI_LEGACY_FRONTIER } },
  { re: /gpt-4o/i, profile: { provider: 'openai', band: 'frontier', label: 'GPT-4o', price: OPENAI_LEGACY_FRONTIER, frontierPrice: OPENAI_LEGACY_FRONTIER } },

  // Google Gemini — Current Gemini 4 / 3.x / 2.5 lineup (Dec 2026)
  { re: /gemini-4.*carbon/i, profile: { provider: 'google', band: 'frontier', label: 'Gemini 4 Carbon', price: GOOGLE_4_FRONTIER, frontierPrice: GOOGLE_4_FRONTIER } },
  { re: /gemini-4.*argon/i, profile: { provider: 'google', band: 'frontier', label: 'Gemini 4 Argon', price: GOOGLE_4_FRONTIER, frontierPrice: GOOGLE_4_FRONTIER } },
  { re: /gemini-4.*neon/i, profile: { provider: 'google', band: 'balanced', label: 'Gemini 4 Neon', price: { input: 2, output: 10 }, frontierPrice: GOOGLE_4_FRONTIER } },
  { re: /gemini-4.*hydrogen/i, profile: { provider: 'google', band: 'fast', label: 'Gemini 4 Hydrogen', price: { input: 0.5, output: 2.5 }, frontierPrice: GOOGLE_4_FRONTIER } },
  { re: /gemini-4/i, profile: { provider: 'google', band: 'frontier', label: 'Gemini 4', price: GOOGLE_4_FRONTIER, frontierPrice: GOOGLE_4_FRONTIER } },
  { re: /gemini-3\.5-flash-lite/i, profile: { provider: 'google', band: 'fast', label: 'Gemini 3.5 Flash-Lite', price: { input: 0.3, output: 2.5 }, frontierPrice: GOOGLE_3_FRONTIER } },
  { re: /gemini-3\.[678]-flash|gemini-3.*flash/i, profile: { provider: 'google', band: 'balanced', label: 'Gemini 3.8 Flash', price: { input: 0.75, output: 3.75 }, frontierPrice: GOOGLE_3_FRONTIER } },
  { re: /gemini-3.*pro/i, profile: { provider: 'google', band: 'frontier', label: 'Gemini 3 Pro', price: GOOGLE_3_FRONTIER, frontierPrice: GOOGLE_3_FRONTIER } },
  { re: /gemini-2\.5-flash-lite/i, profile: { provider: 'google', band: 'fast', label: 'Gemini 2.5 Flash-Lite', price: { input: 0.1, output: 0.4 }, frontierPrice: GOOGLE_25_FRONTIER } },
  { re: /gemini-2\.5-flash/i, profile: { provider: 'google', band: 'fast', label: 'Gemini 2.5 Flash', price: { input: 0.3, output: 2.5 }, frontierPrice: GOOGLE_25_FRONTIER } },
  { re: /gemini-2\.5-pro|gemini/i, profile: { provider: 'google', band: 'frontier', label: 'Gemini 2.5 Pro', price: GOOGLE_25_FRONTIER, frontierPrice: GOOGLE_25_FRONTIER } },
];

/** Classifies any Anthropic, OpenAI, or Google Gemini model ID into provider, band, and pricing. */
export function classifyModel(model: string | undefined, fallbackTier?: AgentUsage['tier']): ModelProfile {
  if (model) {
    const hit = MODEL_RULES.find((r) => r.re.test(model));
    if (hit) return hit.profile;
  }
  if (fallbackTier === 'opus') return { provider: 'anthropic', band: 'frontier', label: 'Opus', price: DEFAULT_PRICES.opus, frontierPrice: ANTHROPIC_LEGACY_FRONTIER };
  if (fallbackTier === 'sonnet') return { provider: 'anthropic', band: 'balanced', label: 'Sonnet', price: DEFAULT_PRICES.sonnet, frontierPrice: ANTHROPIC_LEGACY_FRONTIER };
  if (fallbackTier === 'haiku') return { provider: 'anthropic', band: 'fast', label: 'Haiku', price: DEFAULT_PRICES.haiku, frontierPrice: ANTHROPIC_LEGACY_FRONTIER };
  return { provider: 'other', band: 'balanced', label: model || 'Other', price: DEFAULT_PRICES.other, frontierPrice: ANTHROPIC_LEGACY_FRONTIER };
}

/** Cost in USD of an agent's tokens at a given tier's prices. */
export function costAt(u: Pick<AgentUsage, 'input' | 'output' | 'cacheWrite' | 'cacheRead'>, p: TierPrice): number {
  return (u.input * p.input + u.cacheWrite * p.input * 1.25 + u.cacheRead * p.input * 0.1 + u.output * p.output) / 1_000_000;
}

export type Savings = {
  /** What the session cost with the models that actually ran. */
  actualUsd: number;
  /** The same tokens priced as if every agent had run on its provider's frontier model. */
  allOpusUsd: number;
  /** Alias for allOpusUsd (provider-neutral frontier baseline). */
  baselineUsd: number;
  savedUsd: number;
  /** 0..100; 0 when everything already ran on frontier models. */
  savedPct: number;
  /** Share of tokens that ran on balanced/fast models instead of frontier, 0..100. */
  delegatedPct: number;
  /** Distinct providers detected in the analysed sessions. */
  providers: ModelProvider[];
};

/**
 * Provider-neutral savings report across one or more sessions.
 * Compares each agent's actual model against the frontier model of its own provider.
 */
export function savings(usages: (SessionUsage | undefined)[], prices = DEFAULT_PRICES): Savings {
  const customPrices = prices !== DEFAULT_PRICES;
  let actualUsd = 0;
  let baselineUsd = 0;
  let total = 0;
  let delegated = 0;
  const providerSet = new Set<ModelProvider>();

  for (const u of usages) {
    for (const a of u?.agents ?? []) {
      if (customPrices) {
        actualUsd += costAt(a, prices[a.tier]);
        baselineUsd += costAt(a, prices.opus);
        total += a.tokens;
        if (a.tier !== 'opus') delegated += a.tokens;
        providerSet.add('anthropic');
      } else {
        const profile = classifyModel(a.model, a.tier);
        actualUsd += costAt(a, profile.price);
        baselineUsd += costAt(a, profile.frontierPrice);
        total += a.tokens;
        if (profile.band !== 'frontier') delegated += a.tokens;
        if (profile.provider !== 'other') providerSet.add(profile.provider);
      }
    }
  }
  const savedUsd = Math.max(0, baselineUsd - actualUsd);
  return {
    actualUsd,
    allOpusUsd: baselineUsd,
    baselineUsd,
    savedUsd,
    savedPct: baselineUsd > 0 ? Math.round((savedUsd / baselineUsd) * 100) : 0,
    delegatedPct: total > 0 ? Math.round((delegated / total) * 100) : 0,
    providers: [...providerSet],
  };
}
