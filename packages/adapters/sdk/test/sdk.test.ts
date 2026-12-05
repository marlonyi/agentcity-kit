import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AgentEventSchema, type AgentEvent } from '@agent-city/spec';
import { createAgentCity, toOtelSpans, exportOtlp } from '../src/index.js';
import { startFakeEngine, type Fake } from './fake-engine.js';

let fake: Fake;
beforeEach(async () => { fake = await startFakeEngine(); });
afterEach(async () => { await fake.close(); });

describe('createAgentCity', () => {
  it('batches spec-valid events and measures steps', async () => {
    const ac = createAgentCity({ tool: 'my-agent', url: fake.url, model: 'm1', sessionId: 's1' });
    ac.sessionStart();
    expect(await ac.step('Read', { target: 'a.ts' }, async () => 42)).toBe(42);
    await expect(ac.step('Bash', { target: 'npm test', category: 'test' }, () => { throw new Error('boom'); })).rejects.toThrow('boom');
    ac.plan([{ id: 'n1', label: 'do', state: 'active' }]);
    ac.handoff('reviewer');
    ac.metric({ name: 'tokens', value: 10 });
    await ac.sessionEnd();
    const evs = fake.events as AgentEvent[];
    expect(evs.map((e) => e.kind)).toEqual(['session.start', 'step.start', 'step.end', 'step.start', 'step.end', 'plan.update', 'handoff', 'metric', 'session.end']);
    for (const e of evs) expect(AgentEventSchema.safeParse(e).success).toBe(true);
    expect(evs[2]!.step).toMatchObject({ action: 'Read', category: 'read', status: 'ok' });
    expect(typeof evs[2]!.step!.durationMs).toBe('number');
    expect(evs[4]!.step).toMatchObject({ status: 'error', category: 'test', summary: 'boom' });
  });

  it('never throws when the engine is down', async () => {
    const ac = createAgentCity({ tool: 't', url: 'http://127.0.0.1:1', connectTimeoutMs: 50, requestTimeoutMs: 50 });
    ac.sessionStart();
    await expect(ac.flush()).resolves.toBeUndefined();
    expect(await ac.requestApproval({ action: 'Bash', target: 'rm -rf /' })).toBe('allow');
    const closed = createAgentCity({ tool: 't', url: 'http://127.0.0.1:1', connectTimeoutMs: 50, failOpen: false });
    expect(await closed.requestApproval({ action: 'Bash' })).toBe('deny');
    expect(await ac.lesson.recall('x')).toEqual([]);
    expect(await ac.lesson.write({ text: 'x', evidence: 'e', verified: true })).toHaveProperty('error');
  });

  it('requests approval through /hooks/pre-tool', async () => {
    const ac = createAgentCity({ tool: 't', url: fake.url });
    fake.decision = 'deny';
    expect(await ac.requestApproval({ action: 'Bash', target: 'rm x' })).toBe('deny');
    const req = fake.preTool[0] as { event: AgentEvent };
    expect(req.event.kind).toBe('approval.request');
    expect(req.event.step).toMatchObject({ action: 'Bash', category: 'execute', target: 'rm x' });
    expect(req).toMatchObject({ requireHuman: true });
  });

  it('does not send requireHuman with ordinary events', async () => {
    const ac = createAgentCity({ tool: 't', url: fake.url });
    await ac.step('Bash', { target: 'ls' }, () => 1);
    await ac.flush();
    expect(JSON.stringify(fake.events)).not.toContain('requireHuman');
  });

  it('denies (even with failOpen) when the engine is up but the approval is cut or undecided', async () => {
    const ac = createAgentCity({ tool: 't', url: fake.url, failOpen: true });
    fake.preToolMode = 'cut';
    expect(await ac.requestApproval({ action: 'Bash', target: 'rm x' })).toBe('deny');
    fake.preToolMode = 'garbage';
    expect(await ac.requestApproval({ action: 'Bash', target: 'rm x' })).toBe('deny');
    expect(fake.preTool).toHaveLength(2);
  });

  it('recalls and writes only verified lessons', async () => {
    const ac = createAgentCity({ tool: 't', url: fake.url, project: 'p' });
    const ls = await ac.lesson.recall('vitest');
    expect(ls[0]).toMatchObject({ id: 'L1', project: 'p' });
    expect(await ac.lesson.write({ text: 'x', evidence: 'e', verified: false })).toHaveProperty('error');
    expect(fake.lessons).toHaveLength(0);
    const ok = await ac.lesson.write({ text: 'use x', evidence: 'pnpm test: 3 passed', verified: true });
    expect(ok).toMatchObject({ id: 'L2', source: { tool: 't' } });
  });

  it('redacts secrets before sending', async () => {
    const ac = createAgentCity({ tool: 't', url: fake.url });
    await ac.step('Bash', { target: 'export ANTHROPIC_API_KEY=sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789' }, () => 1);
    await ac.flush();
    expect(JSON.stringify(fake.events)).not.toContain('abcdefghijklmnopqrstuvwxyz0123456789');
  });
});

describe('otel', () => {
  it('maps to OTLP JSON with gen_ai attributes', async () => {
    const ac = createAgentCity({ tool: 'claude-code', url: fake.url, model: 'opus', sessionId: 's9' });
    ac.sessionStart();
    await ac.step('Edit', { target: 'a.ts' }, () => 1);
    await ac.sessionEnd();
    const spans = toOtelSpans(fake.events as AgentEvent[]).resourceSpans[0]!.scopeSpans[0]!.spans;
    expect(spans).toHaveLength(2);
    const tool = spans.find((s) => s.name === 'execute_tool Edit')!;
    const root = spans.find((s) => s.name.startsWith('invoke_agent'))!;
    expect(tool.parentSpanId).toBe(root.spanId);
    expect(tool.traceId).toMatch(/^[0-9a-f]{32}$/);
    const keys = Object.fromEntries(tool.attributes.map((a) => [a.key, a.value]));
    expect(keys['gen_ai.system']).toEqual({ stringValue: 'claude-code' });
    expect(keys['gen_ai.request.model']).toEqual({ stringValue: 'opus' });
    expect(keys['gen_ai.operation.name']).toEqual({ stringValue: 'execute_tool' });
    expect(keys['gen_ai.tool.name']).toEqual({ stringValue: 'Edit' });
    expect(tool.status.code).toBe(1);
  });

  it('exportOtlp posts and never throws', async () => {
    let got: unknown;
    const fakeFetch = (async (_u: unknown, init?: RequestInit) => { got = JSON.parse(String(init?.body)); return new Response('{}'); }) as typeof fetch;
    expect((await exportOtlp([], 'http://otel/v1/traces', { fetch: fakeFetch })).ok).toBe(true);
    expect(got).toHaveProperty('resourceSpans');
    expect((await exportOtlp([], 'http://127.0.0.1:1/v1/traces', { timeoutMs: 200 })).ok).toBe(false);
  });
});
