import { describe, expect, it } from 'vitest';
import { agentUsage, classifyModel, costAt, formatTokens, savings, tierSummary } from '../src/usage.js';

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

describe('savings report', () => {
  const agent = (tier: 'opus' | 'sonnet' | 'haiku', input: number, output: number) =>
    ({ agentId: tier, model: tier, tier, tokens: input + output, input, output, cacheWrite: 0, cacheRead: 0 });
  it('compares the real cost with the same tokens on Opus', () => {
    const u = { total: 0, byTier: {}, updatedAt: '', agents: [agent('opus', 1_000_000, 0), agent('sonnet', 1_000_000, 0), agent('haiku', 2_000_000, 0)] };
    const s = savings([u]);
    expect(s.actualUsd).toBeCloseTo(5 + 3 + 2);
    expect(s.allOpusUsd).toBeCloseTo(20);
    expect(s.savedUsd).toBeCloseTo(10);
    expect(s.savedPct).toBe(50);
    expect(s.delegatedPct).toBe(75);
  });
  it('claims nothing when everything ran on Opus or there is no data', () => {
    expect(savings([{ total: 0, byTier: {}, updatedAt: '', agents: [agent('opus', 100, 100)] }])).toMatchObject({ savedUsd: 0, savedPct: 0, delegatedPct: 0 });
    expect(savings([undefined])).toMatchObject({ actualUsd: 0, savedPct: 0 });
  });
  it('prices cache writes and reads', () => {
    expect(costAt({ input: 0, output: 0, cacheWrite: 1_000_000, cacheRead: 1_000_000 }, { input: 4, output: 0 })).toBeCloseTo(5 + 0.4);
  });

  it('computes provider-neutral savings for OpenAI GPT-6 and Google Gemini 3/2.5 models', () => {
    const gemini = {
      total: 2_000_000,
      byTier: {},
      updatedAt: '',
      agents: [
        { agentId: 'planner', model: 'gemini-3-pro-preview', tier: 'other' as const, tokens: 1_000_000, input: 1_000_000, output: 0, cacheWrite: 0, cacheRead: 0 },
        { agentId: 'worker', model: 'gemini-3.8-flash', tier: 'other' as const, tokens: 1_000_000, input: 1_000_000, output: 0, cacheWrite: 0, cacheRead: 0 },
      ],
    };
    const gs = savings([gemini]);
    expect(gs.providers).toEqual(['google']);
    expect(gs.actualUsd).toBeCloseTo(2.0 + 0.75);
    expect(gs.baselineUsd).toBeCloseTo(4.0);
    expect(gs.savedPct).toBe(31);
    expect(gs.delegatedPct).toBe(50);

    const openai = {
      total: 2_000_000,
      byTier: {},
      updatedAt: '',
      agents: [
        { agentId: 'main', model: 'gpt-6.2-astra', tier: 'other' as const, tokens: 1_000_000, input: 1_000_000, output: 0, cacheWrite: 0, cacheRead: 0 },
        { agentId: 'helper', model: 'gpt-6.2-sol', tier: 'other' as const, tokens: 1_000_000, input: 1_000_000, output: 0, cacheWrite: 0, cacheRead: 0 },
      ],
    };
    const os = savings([openai]);
    expect(os.providers).toEqual(['openai']);
    expect(os.actualUsd).toBeCloseTo(8 + 2);
    expect(os.baselineUsd).toBeCloseTo(16);
    expect(os.savedPct).toBe(38);
    expect(classifyModel('claude-fable-5-2').provider).toBe('anthropic');
    expect(classifyModel('gpt-6-luna').band).toBe('fast');
    expect(classifyModel('gemini-3.5-flash-lite').band).toBe('fast');
  });
});
