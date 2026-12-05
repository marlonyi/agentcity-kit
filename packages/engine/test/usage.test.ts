import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createUsageReader, modelTier, parseUsage, safeTranscriptPath } from '../src/usage.js';

const line = (id: string, model: string, u: Record<string, number>) => JSON.stringify({ message: { id, model, usage: u } });

describe('token usage from Claude Code transcripts', () => {
  it('counts each reply once even when it is written once per content block', () => {
    const text = [
      line('m1', 'claude-opus-5-5', { input_tokens: 10, output_tokens: 5 }),
      line('m1', 'claude-opus-5-5', { input_tokens: 10, output_tokens: 50, cache_creation_input_tokens: 100, cache_read_input_tokens: 9000 }),
      line('m2', 'claude-opus-5-5', { input_tokens: 1, output_tokens: 1 }),
      line('m3', '<synthetic>', { input_tokens: 999 }),
      '{"usage" broken',
    ].join('\n');
    expect(parseUsage(text).get('claude-opus-5-5')).toEqual({ input: 11, output: 51, cacheWrite: 100, cacheRead: 9000 });
    expect(parseUsage(text).has('<synthetic>')).toBe(false);
  });

  it('maps models to tiers', () => {
    expect(modelTier('claude-opus-5-5')).toBe('opus');
    expect(modelTier('claude-sonnet-5-5')).toBe('sonnet');
    expect(modelTier('claude-haiku-5-5')).toBe('haiku');
    expect(modelTier('gpt-x')).toBe('other');
  });

  it('reads the main agent and each subagent of a session, only inside ~/.claude', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-usage-'));
    const proj = path.join(home, '.claude', 'projects', 'p');
    fs.mkdirSync(path.join(proj, 'sess', 'subagents'), { recursive: true });
    const main = path.join(proj, 'sess.jsonl');
    fs.writeFileSync(main, line('a', 'claude-opus-5-5', { input_tokens: 100, output_tokens: 20 }));
    fs.writeFileSync(path.join(proj, 'sess', 'subagents', 'agent-w1.jsonl'), line('b', 'claude-sonnet-5-5', { input_tokens: 300, output_tokens: 30 }));
    fs.writeFileSync(path.join(proj, 'sess', 'subagents', 'agent-r1.jsonl'), line('c', 'claude-haiku-5-5', { input_tokens: 50, output_tokens: 5 }));
    fs.writeFileSync(path.join(proj, 'sess', 'subagents', 'notes.txt'), 'ignored');

    expect(safeTranscriptPath(main, home)).toBe(path.resolve(main));
    expect(safeTranscriptPath(path.join(home, 'x.jsonl'), home)).toBeUndefined();

    const u = createUsageReader().session(main)!;
    expect(u.total).toBe(505);
    expect(u.byTier).toEqual({ opus: 120, sonnet: 330, haiku: 55 });
    expect(u.agents.map((a) => [a.agentId, a.tier, a.tokens]).sort()).toEqual([
      ['main', 'opus', 120], ['r1', 'haiku', 55], ['w1', 'sonnet', 330],
    ]);
    expect(createUsageReader().session(path.join(proj, 'missing.jsonl'))).toBeUndefined();
  });
});
