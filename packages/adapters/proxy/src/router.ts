import type { Provider } from './parse.js';

export type RouteMode = 'off' | 'budget' | 'auto' | 'orchestrate';
export type AgentRole = 'orchestrator' | 'executor' | 'reader';

export type OrchestrationProfile = {
  orchestrator: string;
  executor: string;
  reader: string;
};

/**
 * 3-tier orchestration base models per provider (verified Dec 2026):
 * - orchestrator: highest capability (planning, architecture, review)
 * - executor: balanced workhorse (code edits, builds, tests)
 * - reader: fast/low-cost (file reads, search, grep, short summaries)
 */
export const ORCHESTRATION_PROFILES: Record<Provider, OrchestrationProfile> = {
  anthropic: {
    orchestrator: 'claude-opus-5-5',
    executor: 'claude-sonnet-5-5',
    reader: 'claude-haiku-5-5',
  },
  openai: {
    orchestrator: 'gpt-6.2-astra',
    executor: 'gpt-6.2-sol',
    reader: 'gpt-6-luna',
  },
  google: {
    orchestrator: 'gemini-4-carbon',
    executor: 'gemini-4-neon',
    reader: 'gemini-4-hydrogen',
  },
};

export type RouteConfig = {
  /**
   * 'off': observe only.
   * 'budget': downgrade when >= warnRatio of budgetTokens.
   * 'auto': budget + simple short turns.
   * 'orchestrate': 3-tier role routing (orchestrator / executor / reader) + budget guard.
   */
  mode: RouteMode;
  /** Session token budget threshold for automatic downgrade. */
  budgetTokens?: number;
  /** Fraction of budgetTokens (0..1) that triggers downgrade. Default: 0.8 (80%). */
  budgetWarnRatio?: number;
  /** Maximum JSON payload length (chars) considered a simple turn in 'auto' mode. Default: 1600. */
  simplePromptMaxChars?: number;
  /** Explicit model -> targetModel overrides. */
  overrides?: Record<string, string>;
};

export type RouteDecision = {
  routed: boolean;
  fromModel: string;
  toModel: string;
  reason: 'budget' | 'simple' | 'role' | 'override' | 'none';
};

type DowngradeEntry = {
  match: RegExp;
  /** Target when downgrading a simple turn (frontier -> balanced/fast). */
  simple?: string;
  /** Target when under budget pressure (frontier -> balanced, balanced -> fast). */
  budget: string;
};

const DOWNGRADES: Record<Provider, DowngradeEntry[]> = {
  anthropic: [
    { match: /fable/i, simple: 'claude-opus-5-5', budget: 'claude-sonnet-5-5' },
    { match: /opus/i, simple: 'claude-sonnet-5-5', budget: 'claude-sonnet-5-5' },
    { match: /sonnet/i, budget: 'claude-haiku-5-5' },
  ],
  openai: [
    { match: /gpt-6.*astra/i, simple: 'gpt-6.2-sol', budget: 'gpt-6.2-sol' },
    { match: /gpt-6.*sol/i, budget: 'gpt-6.1-terra' },
    { match: /gpt-6.*terra/i, budget: 'gpt-6-luna' },
    { match: /^(o[13]|gpt-5|gpt-4o|gpt-4\.1)(?!.*mini|.*nano)/i, simple: 'gpt-6.2-sol', budget: 'gpt-6-luna' },
  ],
  google: [
    { match: /gemini-4.*carbon|gemini-4.*argon/i, simple: 'gemini-4-neon', budget: 'gemini-4-neon' },
    { match: /gemini-4.*neon/i, budget: 'gemini-4-hydrogen' },
    { match: /gemini-4/i, simple: 'gemini-3.8-flash', budget: 'gemini-3.8-flash' },
    { match: /gemini-3.*pro/i, simple: 'gemini-3.8-flash', budget: 'gemini-3.8-flash' },
    { match: /gemini-3.*flash(?!-lite)/i, budget: 'gemini-3.5-flash-lite' },
    { match: /gemini-2\.5-pro/i, simple: 'gemini-2.5-flash', budget: 'gemini-2.5-flash' },
    { match: /gemini-2\.5-flash(?!-lite)/i, budget: 'gemini-2.5-flash-lite' },
  ],
};

function hasComplexFlags(bodyText: string): boolean {
  return /"thinking"\s*:\s*\{|"reasoning_effort"\s*:\s*"high"|"thinkingConfig"/i.test(bodyText);
}

/**
 * Decides whether to route an outgoing LLM request to a role-matched or cheaper model of the same provider.
 * Pure function: never throws, never changes provider.
 */
export function decideRoute(input: {
  provider: Provider;
  model: string | undefined;
  bodyText: string;
  sessionTokens: number;
  role?: AgentRole;
  config?: RouteConfig;
}): RouteDecision {
  const { provider, model, bodyText, sessionTokens, role, config } = input;
  if (!model || !config || config.mode === 'off') {
    return { routed: false, fromModel: model ?? '', toModel: model ?? '', reason: 'none' };
  }

  const explicit = config.overrides?.[model];
  if (explicit && explicit !== model) {
    return { routed: true, fromModel: model, toModel: explicit, reason: 'override' };
  }

  // 3-tier role-based orchestration (x-agentcity-role: orchestrator | executor | reader)
  if (role && (config.mode === 'orchestrate' || config.mode === 'auto')) {
    const profile = ORCHESTRATION_PROFILES[provider];
    const target = profile[role];
    if (target && target !== model) {
      return { routed: true, fromModel: model, toModel: target, reason: 'role' };
    }
  }

  const rules = DOWNGRADES[provider] ?? [];
  const entry = rules.find((r) => r.match.test(model));
  if (!entry) {
    return { routed: false, fromModel: model, toModel: model, reason: 'none' };
  }

  const ratio = config.budgetWarnRatio ?? 0.8;
  if (config.budgetTokens && config.budgetTokens > 0 && sessionTokens >= config.budgetTokens * ratio) {
    if (entry.budget !== model) {
      return { routed: true, fromModel: model, toModel: entry.budget, reason: 'budget' };
    }
  }

  const maxChars = config.simplePromptMaxChars ?? 1600;
  if ((config.mode === 'auto' || config.mode === 'orchestrate') && entry.simple && entry.simple !== model && bodyText.length <= maxChars && !hasComplexFlags(bodyText)) {
    return { routed: true, fromModel: model, toModel: entry.simple, reason: 'simple' };
  }

  return { routed: false, fromModel: model, toModel: model, reason: 'none' };
}

/** Rewrites the outgoing request URL or JSON body for a routed model. Falls back cleanly on any error. */
export function rewriteRequestForRoute(
  provider: Provider,
  url: string,
  body: Buffer,
  decision: RouteDecision,
): { url: string; body: Buffer } {
  if (!decision.routed) return { url, body };
  try {
    if (provider === 'google') {
      const escaped = decision.fromModel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const nextUrl = url.replace(new RegExp(`(/models/)${escaped}(?=:|$)`), `$1${decision.toModel}`);
      return { url: nextUrl, body };
    }
    const parsed = JSON.parse(body.toString('utf8')) as Record<string, unknown>;
    if (typeof parsed === 'object' && parsed !== null) {
      parsed.model = decision.toModel;
      return { url, body: Buffer.from(JSON.stringify(parsed), 'utf8') };
    }
  } catch {
    // Principle 6: never break the user's agent on malformed payloads
  }
  return { url, body };
}
