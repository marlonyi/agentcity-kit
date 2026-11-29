import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseEvent, type AgentEvent } from '@agentcity/spec';
import { createAgentCity, createDirector, defaultRouter, DependencyCycleError, type Specialist, type TaskResult } from '../src/index.js';
import { startFakeEngine, type Fake } from './fake-engine.js';

let fake: Fake;
beforeEach(async () => { fake = await startFakeEngine(); });
afterEach(async () => { await fake.close(); });

const ac = () => createAgentCity({ tool: 'director-test', url: fake.url, agentId: 'director' });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function spec(id: string, cost: number, quality: number, skills: string[], run?: Specialist['run']): Specialist {
  return { id, role: 'coder', model: `m-${id}`, costPer1kTokensUsd: cost, quality, skills, run: run ?? (async () => ({ ok: true, summary: id })) };
}

describe('createDirector', () => {
  it('routes by cost, then quality, respecting minQuality', () => {
    const a = spec('a', 1, 0.6, ['code']);
    const b = spec('b', 3, 0.9, ['code']);
    const c = spec('c', 1, 0.8, ['code']);
    const none = new Set<string>();
    expect(defaultRouter({ id: 't', label: 't', needs: ['code'] }, [a, b, c], none)?.id).toBe('c');
    expect(defaultRouter({ id: 't', label: 't', needs: ['code'], minQuality: 0.85 }, [a, b, c], none)?.id).toBe('b');
    expect(defaultRouter({ id: 't', label: 't', needs: ['test'] }, [a, b, c], none)).toBeUndefined();
  });

  it('runs a DAG in order with bounded parallelism and emits valid events', async () => {
    let active = 0; let peak = 0; const order: string[] = [];
    const run: Specialist['run'] = async (t, ctx) => {
      active++; peak = Math.max(peak, active); await sleep(20); order.push(t.id); active--;
      return { ok: true, summary: `${t.id} deps=${Object.keys(ctx.deps).join(',')}` };
    };
    const d = createDirector({ agentcity: ac(), specialists: [spec('x', 1, 0.7, ['a'], run)], maxParallel: 2 });
    const r = await d.run('goal', [
      { id: '1', label: 'one', needs: ['a'] }, { id: '2', label: 'two', needs: ['a'] }, { id: '3', label: 'three', needs: ['a'] },
      { id: '4', label: 'four', needs: ['a'], dependsOn: ['1', '2', '3'] },
    ]);
    expect(peak).toBe(2);
    expect(order[3]).toBe('4');
    expect(r.results['4']!.summary).toBe('4 deps=1,2,3');
    expect(r.plan.every((n) => n.state === 'done')).toBe(true);
    expect(r.costUsd).toBeCloseTo(4);
    const evs = fake.events as AgentEvent[];
    for (const e of evs) expect(parseEvent(e).ok).toBe(true);
    const kinds = evs.map((e) => e.kind);
    expect(kinds.filter((k) => k === 'handoff')).toHaveLength(4);
    expect(kinds.filter((k) => k === 'step.end')).toHaveLength(4);
    expect(kinds.at(-1)).toBe('metric');
    const end = evs.find((e) => e.kind === 'step.end')!;
    expect(end.agent).toMatchObject({ id: 'x', parentId: 'director' });
    expect(end.step!.costUsd).toBeCloseTo(1);
  });

  it('detects cycles', async () => {
    const d = createDirector({ agentcity: ac(), specialists: [spec('x', 1, 1, ['a'])] });
    await expect(d.run('g', [
      { id: 'a', label: 'a', needs: [], dependsOn: ['b'] }, { id: 'b', label: 'b', needs: [], dependsOn: ['a'] },
    ])).rejects.toBeInstanceOf(DependencyCycleError);
  });

  it('prunes tasks over budget and their dependents', async () => {
    const d = createDirector({ agentcity: ac(), specialists: [spec('x', 1, 1, ['a'])], budgetUsd: 1.5, maxParallel: 1 });
    const r = await d.run('g', [
      { id: '1', label: 'one', needs: ['a'] }, { id: '2', label: 'two', needs: ['a'] },
      { id: '3', label: 'three', needs: ['a'], dependsOn: ['2'] },
    ]);
    expect(r.costUsd).toBeCloseTo(1);
    expect(r.pruned.map((p) => p.id)).toEqual(['2', '3']);
    expect(r.pruned[0]!.reason).toMatch(/budget/);
  });

  it('prunes on approval deny', async () => {
    fake.decision = 'deny';
    let ran = false;
    const d = createDirector({ agentcity: ac(), specialists: [spec('x', 1, 1, ['a'], async () => { ran = true; return { ok: true }; })] });
    const r = await d.run('g', [{ id: '1', label: 'deploy', needs: ['a'], requiresApproval: true }]);
    expect(ran).toBe(false);
    expect(r.pruned).toEqual([{ id: '1', reason: 'approval denied' }]);
    expect(fake.preTool).toHaveLength(1);
    expect(fake.preTool[0]).toMatchObject({ requireHuman: true });
  });

  it('falls back to another specialist by quality', async () => {
    const cheap = spec('cheap', 0.1, 0.5, ['a'], async () => ({ ok: false, error: 'bad' }));
    const mid = spec('mid', 1, 0.7, ['a'], async () => ({ ok: true, summary: 'mid' }));
    const top = spec('top', 5, 0.95, ['a'], async () => ({ ok: true, summary: 'top' }));
    const d = createDirector({ agentcity: ac(), specialists: [cheap, mid, top] });
    const r = await d.run('g', [{ id: '1', label: 't', needs: ['a'] }]);
    expect(r.results['1']).toMatchObject({ ok: true, specialistId: 'top' });
    const failing = createDirector({ agentcity: ac(), specialists: [cheap], fallback: true });
    const r2 = await failing.run('g', [{ id: '1', label: 't', needs: ['a'] }]);
    expect(r2.failed).toEqual([{ id: '1', reason: 'bad' }]);
  });

  it('passes recalled lessons and writes only verified ones', async () => {
    let seen = '';
    const s = spec('x', 1, 1, ['a'], async (_t, ctx): Promise<TaskResult> => {
      seen = ctx.lessons[0]?.text ?? '';
      return { ok: true, verifiedLesson: { text: 'use vitest', evidence: 'pnpm test: 5 passed' } };
    });
    const d = createDirector({ agentcity: ac(), specialists: [s] });
    await d.run('g', [{ id: '1', label: 'fix tests', needs: ['a'] }, { id: '2', label: 'other', needs: ['a'] }]);
    expect(seen).toMatch(/about (fix tests|other)/);
    expect(fake.lessons).toHaveLength(2);
    expect(fake.lessons[0]).toMatchObject({ verified: true, text: 'use vitest' });
  });

  it('supports prune(taskId) and cancel()', async () => {
    // Cancel from inside the first task so the test does not depend on timer races.
    let d!: ReturnType<typeof createDirector>;
    const s = spec('x', 1, 1, ['a'], async () => { await sleep(5); d.cancel(); return { ok: true }; });
    d = createDirector({ agentcity: ac(), specialists: [s], maxParallel: 1 });
    const p = d.run('g', [{ id: '1', label: 'a', needs: ['a'] }, { id: '2', label: 'b', needs: ['a'] }, { id: '3', label: 'c', needs: ['a'] }]);
    d.prune('2');
    const r = await p;
    expect(r.plan.find((n) => n.id === '1')!.state).toBe('done');
    expect(r.pruned.map((x) => x.id).sort()).toEqual(['2', '3']);
  });
});
