import { describe, expect, it } from 'vitest';
import { agentUsage, formatTokens, tierSummary } from '../src/usage.js';

describe('usage formatting', () => {
  it('formats token counts compactly', () => {
    expect([formatTokens(950), formatTokens(1200), formatTokens(12_345), formatTokens(2_500_000), formatTokens(-1)])
      .toEqual(['950', '1.2k', '12k', '2.5M', '0']);
  });
  it('summarises tiers and finds an agent', () => {
    const u = { total: 3, byTier: { haiku: 1000, opus: 120_000 }, updatedAt: '',
      agents: [{ agentId: 'w1', model: 'claude-sonnet-5-5', tier: 'sonnet' as const, tokens: 5, input: 5, output: 0, cacheWrite: 0, cacheRead: 0 }] };
    expect(tierSummary(u)).toBe('Opus 120k · Haiku 1k');
    expect(agentUsage(u, 'w1')?.tier).toBe('sonnet');
    expect(agentUsage(u, 'x')).toBeUndefined();
    expect(tierSummary(undefined)).toBe('');
  });
});
