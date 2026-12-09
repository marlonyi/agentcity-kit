import { describe, expect, it } from 'vitest';
import { createEvent } from '@agent-city/spec';
import { createEventUsageTracker, extractEventTokens, modelTier, parseUsage, safeTranscriptPath } from '../src/usage.js';

describe('universal multi-provider event token tracking', () => {
  it('classifies Anthropic, OpenAI, and Google Gemini models into frontier/balanced/fast tiers', () => {
    expect(modelTier('claude-fable-5-2')).toBe('opus');
    expect(modelTier('claude-sonnet-5-5')).toBe('sonnet');
    expect(modelTier('claude-haiku-5-5')).toBe('haiku');
    expect(modelTier('gpt-6.2-astra')).toBe('opus');
    expect(modelTier('gpt-6.2-sol')).toBe('sonnet');
    expect(modelTier('gpt-6-luna')).toBe('haiku');
    expect(modelTier('gemini-4-carbon')).toBe('opus');
    expect(modelTier('gemini-4-neon')).toBe('sonnet');
    expect(modelTier('gemini-4-hydrogen')).toBe('haiku');
  });

  it('extracts in/out tokens from proxy and MCP step summaries and accumulates session usage', () => {
    const tracker = createEventUsageTracker();
    const e1 = createEvent({
      source: { tool: 'proxy' },
      session: { id: 's-gemini' },
      agent: { id: 'main', model: 'gemini-4-neon' },
      kind: 'step.end',
      step: { action: 'llm.call', category: 'communicate', status: 'ok', summary: 'HTTP 200 · in 1500 · out 400' },
    });
    expect(extractEventTokens(e1)).toEqual({ input: 1500, output: 400 });

    const u1 = tracker.record(e1);
    expect(u1?.total).toBe(1900);
    expect(u1?.byTier.sonnet).toBe(1900);
    expect(u1?.agents[0]).toMatchObject({ agentId: 'main', model: 'gemini-4-neon', tier: 'sonnet', input: 1500, output: 400, tokens: 1900 });

    const e2 = createEvent({
      source: { tool: 'proxy' },
      session: { id: 's-gemini' },
      agent: { id: 'helper', model: 'gemini-4-hydrogen' },
      kind: 'step.end',
      step: { action: 'llm.call', category: 'communicate', status: 'ok', summary: 'HTTP 200 · in 600 · out 100' },
    });
    const u2 = tracker.record(e2);
    expect(u2?.total).toBe(2600);
    expect(u2?.byTier.sonnet).toBe(1900);
    expect(u2?.byTier.haiku).toBe(700);
    expect(u2?.agents).toHaveLength(2);
  });

  it('parses Antigravity transcript.jsonl PLANNER_RESPONSE token usage', () => {
    const sample = [
      '{"step_index":0,"source":"USER_EXPLICIT","type":"USER_INPUT","content":"hi"}',
      '{"step_index":1,"source":"MODEL","type":"PLANNER_RESPONSE","model":"gemini-4-neon-medium","input_tokens":21937,"cache_read_tokens":0,"output_tokens":357}',
      '{"step_index":5,"source":"MODEL","type":"PLANNER_RESPONSE","model":"gemini-4-neon-medium","input_tokens":2423,"cache_read_tokens":21938,"output_tokens":96}',
    ].join('\n');
    const usage = parseUsage(sample);
    expect(usage.get('gemini-4-neon-medium')).toEqual({
      input: 21937 + 2423,
      output: 357 + 96,
      cacheWrite: 0,
      cacheRead: 21938,
    });
    expect(safeTranscriptPath('/home/u/.gemini/antigravity/brain/abc/.system_generated/logs/transcript.jsonl', '/home/u')).toBeTruthy();
  });
});
