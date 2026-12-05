import { describe, expect, it } from 'vitest';
import { parseEvent, type AgentEvent } from '@agent-city/spec';
import { AgentCityApprovalDeniedError, createLangGraphHandler, estimateLlmCost } from '../src/index.js';

function fakeEngine(decision: 'allow' | 'deny' = 'allow', up = true, cut = false) {
  const events: AgentEvent[] = [];
  const preTool: unknown[] = [];
  const fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (!up) throw new Error('ECONNREFUSED');
    if (u.endsWith('/health')) return new Response(JSON.stringify({ ok: true }), { status: 200 });
    if (u.endsWith('/events')) {
      const body = JSON.parse(String(init?.body)) as AgentEvent | AgentEvent[];
      events.push(...(Array.isArray(body) ? body : [body]));
      return new Response('{"accepted":1,"rejected":0}');
    }
    if (u.endsWith('/hooks/pre-tool')) {
      preTool.push(JSON.parse(String(init?.body)));
      if (cut) throw new TypeError('fetch failed: socket hang up');
      return new Response(JSON.stringify({ decision }));
    }
    return new Response('{}', { status: 404 });
  }) as typeof globalThis.fetch;
  return { events, preTool, fetch };
}

const meta = (node: string, step = 1) => ({ langgraph_node: node, langgraph_step: step, langgraph_triggers: [] });

async function runGraph(h: ReturnType<typeof createLangGraphHandler>) {
  await h.handleChainStart({ id: ['langgraph', 'CompiledStateGraph'] }, {}, 'root', undefined, [], {}, undefined, 'LangGraph');
  await h.handleChainStart({ id: ['RunnableCallable'] }, {}, 'n1', 'root', [], meta('agent'), undefined, 'agent');
  await h.handleChatModelStart({ id: ['langchain', 'chat_models', 'openai', 'ChatOpenAI'], kwargs: { model: 'gpt-4o-mini' } }, [[]], 'llm1', 'n1',
    { invocation_params: { model: 'gpt-4o-mini' } }, [], meta('agent'));
  await h.handleLLMEnd({ generations: [[{ text: 'hi' }]], llmOutput: { tokenUsage: { promptTokens: 1000, completionTokens: 500, totalTokens: 1500 } } }, 'llm1');
  await h.handleChainEnd({}, 'n1');
  await h.handleChainStart({ id: ['RunnableCallable'] }, {}, 'n2', 'root', [], meta('tools', 2), undefined, 'tools');
  await h.handleToolStart({ id: ['tool'], name: 'bash' }, '{"command":"ls"}', 't1', 'n2', [], meta('tools', 2), 'bash');
  await h.handleToolEnd({ content: 'file.txt' }, 't1');
  await h.handleChainEnd({}, 'n2');
  await h.handleChainEnd({}, 'root');
}

describe('AgentCityCallbackHandler', () => {
  it('translates a graph run into valid spec events', async () => {
    const eng = fakeEngine();
    const h = createLangGraphHandler({ fetch: eng.fetch, nodes: ['agent', 'tools'], sessionId: 's1' });
    await runGraph(h);
    const kinds = eng.events.map((e) => e.kind);
    expect(kinds[0]).toBe('session.start');
    expect(kinds.at(-1)).toBe('session.end');
    expect(kinds).toContain('handoff');
    for (const e of eng.events) expect(parseEvent(e).ok).toBe(true);

    const llmEnd = eng.events.find((e) => e.kind === 'step.end' && e.step?.action === 'llm')!;
    expect(llmEnd.step?.costUsd).toBeCloseTo((1000 * 0.15 + 500 * 0.6) / 1e6);
    expect((llmEnd.step as Record<string, unknown>).tokens).toEqual({ input: 1000, output: 500 });

    const tool = eng.events.find((e) => e.kind === 'step.start' && e.step?.action === 'bash')!;
    expect(tool.step?.category).toBe('execute');

    const plans = eng.events.filter((e) => e.kind === 'plan.update');
    expect(plans.at(-1)!.plan!.nodes.map((n) => n.state)).toEqual(['done', 'done']);
    const handoff = eng.events.find((e) => e.kind === 'handoff') as Record<string, unknown>;
    expect(handoff.handoff).toMatchObject({ toAgentId: 'tools' });
  });

  it('blocks a tool for real when approval is denied', async () => {
    const eng = fakeEngine('deny');
    const h = createLangGraphHandler({ fetch: eng.fetch, requireApprovalFor: (name) => name === 'bash' });
    expect(h.raiseError).toBe(true);
    await expect(h.handleToolStart({ name: 'bash' }, '{"command":"rm -rf /"}', 't1', undefined, [], {}, 'bash')).rejects.toBeInstanceOf(AgentCityApprovalDeniedError);
    await h.client.flush();
    expect(eng.preTool).toHaveLength(1);
    expect(eng.preTool[0]).toMatchObject({ requireHuman: true });
    expect(eng.events.some((e) => e.step?.status === 'blocked')).toBe(true);
  });

  it('denies when the engine is up but the approval request is cut mid-way', async () => {
    const eng = fakeEngine('allow', true, true);
    const h = createLangGraphHandler({ fetch: eng.fetch, failOpen: true, requireApprovalFor: () => true });
    await expect(h.handleToolStart({ name: 'bash' }, 'rm -rf /', 't1')).rejects.toBeInstanceOf(AgentCityApprovalDeniedError);
    expect(eng.preTool).toHaveLength(1);
  });

  it('tools without requireApprovalFor do not ask the engine', async () => {
    const eng = fakeEngine();
    const h = createLangGraphHandler({ fetch: eng.fetch });
    await h.handleToolStart({ name: 'bash' }, 'ls', 't1');
    await h.handleToolEnd('ok', 't1');
    await h.client.flush();
    expect(eng.preTool).toHaveLength(0);
    expect(JSON.stringify(eng.events)).not.toContain('requireHuman');
  });

  it('allows when approved and fails open when the engine is down', async () => {
    const ok = fakeEngine('allow');
    const h = createLangGraphHandler({ fetch: ok.fetch, requireApprovalFor: () => true });
    await expect(h.handleToolStart({ name: 'write_file' }, 'x', 't1')).resolves.toBeUndefined();
    const down = fakeEngine('deny', false);
    const h2 = createLangGraphHandler({ fetch: down.fetch, requireApprovalFor: () => true });
    await expect(h2.handleToolStart({ name: 'write_file' }, 'x', 't1')).resolves.toBeUndefined();
    await expect(h2.handleToolEnd('ok', 't1')).resolves.toBeUndefined();
    await h2.client.flush();
  });

  it('redacts secrets and reports errors', async () => {
    const eng = fakeEngine();
    const h = createLangGraphHandler({ fetch: eng.fetch });
    await h.handleToolStart({ name: 'http' }, 'Authorization: Bearer abcdefghijklmnop', 't1');
    await h.handleToolError(new Error('boom'), 't1');
    await h.client.flush();
    expect(JSON.stringify(eng.events)).not.toContain('abcdefghijklmnop');
    expect(eng.events.find((e) => e.kind === 'step.end')!.step).toMatchObject({ status: 'error', summary: 'boom' });
  });

  it('estimates cost by model prefix', () => {
    expect(estimateLlmCost('claude-sonnet-4-5', { input: 1e6, output: 0 })).toBe(3);
    expect(estimateLlmCost('unknown-model', { input: 1, output: 1 })).toBeUndefined();
  });
});
