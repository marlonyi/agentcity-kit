import { describe, expect, it } from 'vitest';
import { createEvent, type AgentEvent } from '@agent-city/spec';
import { FAIL_LIMIT, READ_LIMIT, WINDOW_MS, createLoopGuard } from '../src/loops.js';

const ev = (kind: string, action: string, category: string, target: string, status?: string, agent = 'main'): AgentEvent =>
  createEvent({ source: { tool: 'claude-code' }, session: { id: 's' }, agent: { id: agent }, kind,
    step: { action, category, target, ...(status ? { status } : {}) } } as never);
const run = (status: string) => ev('step.end', 'Bash', 'execute', 'pnpm   test', status);
const nextRun = ev('step.start', 'Bash', 'execute', 'pnpm test');
const read = (status = 'ok', agent = 'main') => ev('step.end', 'Read', 'read', 'src/a.ts', status, agent);
const nextRead = ev('step.start', 'Read', 'read', 'src/a.ts');

describe('loop guard', () => {
  it('blocks the same command after repeated failures, once, then lets it through again', () => {
    const g = createLoopGuard();
    for (let i = 0; i < FAIL_LIMIT - 1; i++) g.onEvent(run('error'));
    expect(g.check(nextRun)).toBeUndefined();
    g.onEvent(run('error'));
    expect(g.check(nextRun)).toMatch(/failed 3 times/);
    expect(g.check(nextRun)).toBeUndefined(); // nudges, never locks out
  });

  it('a success resets the failure count', () => {
    const g = createLoopGuard();
    g.onEvent(run('error')); g.onEvent(run('error')); g.onEvent(run('ok')); g.onEvent(run('error'));
    expect(g.check(nextRun)).toBeUndefined();
  });

  it('blocks re-reading the same unchanged file; a write to it makes reading legitimate again', () => {
    const g = createLoopGuard();
    for (let i = 0; i < READ_LIMIT; i++) g.onEvent(read());
    expect(g.check(nextRead)).toMatch(/already read/);
    for (let i = 0; i < READ_LIMIT; i++) g.onEvent(read());
    g.onEvent(ev('step.end', 'Edit', 'write', 'src/a.ts', 'ok'));
    expect(g.check(nextRead)).toBeUndefined();
  });

  it('counts per agent and forgets old events', () => {
    let t = 0;
    const g = createLoopGuard(() => t);
    for (let i = 0; i < READ_LIMIT; i++) g.onEvent(read('ok', 'other'));
    expect(g.check(nextRead)).toBeUndefined();
    for (let i = 0; i < FAIL_LIMIT; i++) g.onEvent(run('error'));
    t += WINDOW_MS + 1;
    expect(g.check(nextRun)).toBeUndefined();
  });
});
