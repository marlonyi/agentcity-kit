import { createAgentCity, type AgentCity, type AgentCityOptions } from '@agent-city/sdk';
import { categorize, newId, type PlanNode, type StepCategory } from '@agent-city/spec';

/** Price per 1M tokens (USD). */
export type ModelPrice = { inputPer1M: number; outputPer1M: number };

/** Rough public list prices used only for an estimate; override with `pricing`. Matched by model-name prefix. */
export const DEFAULT_PRICING: Record<string, ModelPrice> = {
  'gpt-4o-mini': { inputPer1M: 0.15, outputPer1M: 0.6 },
  'gpt-4o': { inputPer1M: 2.5, outputPer1M: 10 },
  'gpt-4.1-mini': { inputPer1M: 0.4, outputPer1M: 1.6 },
  'gpt-4.1': { inputPer1M: 2, outputPer1M: 8 },
  'claude-3-5-haiku': { inputPer1M: 0.8, outputPer1M: 4 },
  'claude-haiku': { inputPer1M: 1, outputPer1M: 5 },
  'claude-sonnet': { inputPer1M: 3, outputPer1M: 15 },
  'claude-3-5-sonnet': { inputPer1M: 3, outputPer1M: 15 },
  'claude-opus': { inputPer1M: 15, outputPer1M: 75 },
  'gemini-1.5-flash': { inputPer1M: 0.075, outputPer1M: 0.3 },
  'gemini-2.0-flash': { inputPer1M: 0.1, outputPer1M: 0.4 },
};

export type TokenUsage = { input: number; output: number };

export function estimateLlmCost(model: string | undefined, usage: TokenUsage, pricing: Record<string, ModelPrice> = DEFAULT_PRICING): number | undefined {
  if (!model) return undefined;
  const m = model.toLowerCase();
  const key = Object.keys(pricing).filter((k) => m.startsWith(k.toLowerCase()) || m.includes(k.toLowerCase())).sort((a, b) => b.length - a.length)[0];
  if (!key) return undefined;
  const p = pricing[key]!;
  return (usage.input * p.inputPer1M + usage.output * p.outputPer1M) / 1_000_000;
}

/** Thrown from handleToolStart when a human (or policy) denies the tool call. Requires raiseError (set by default). */
export class AgentCityApprovalDeniedError extends Error {
  readonly toolName: string;
  constructor(toolName: string, reason?: string) {
    super(`AgentCity: tool "${toolName}" was denied${reason ? `: ${reason}` : ''}`);
    this.name = 'AgentCityApprovalDeniedError';
    this.toolName = toolName;
  }
}

export type LangGraphHandlerOptions = Partial<AgentCityOptions> & {
  /** Existing SDK client (otherwise one is created with `tool: 'langgraph'`). */
  client?: AgentCity;
  /** Known graph node names, emitted up-front as the plan. Nodes seen at runtime are appended. */
  nodes?: string[];
  /** Return true to require a human decision (engine /hooks/pre-tool) before running a tool. */
  requireApprovalFor?: (toolName: string, input: unknown) => boolean;
  /** Emit a `handoff` when execution moves from one graph node to another. Default true. */
  handoffs?: boolean;
  pricing?: Record<string, ModelPrice>;
  /** Emit session.start/end around the outermost run. Default true. */
  manageSession?: boolean;
};

type Json = Record<string, unknown>;
type Serialized = { id?: string[]; name?: string; kwargs?: Json } | undefined;

type Run = {
  stepId: string;
  action: string;
  category: StepCategory;
  target?: string;
  t0: number;
  kind: 'node' | 'tool' | 'llm' | 'root';
  node?: string;
  model?: string;
};

const now = (): number => performance.now();

function str(v: unknown, max = 160): string | undefined {
  if (v === undefined || v === null) return undefined;
  const s = typeof v === 'string' ? v : (() => { try { return JSON.stringify(v); } catch { return String(v); } })();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function serializedName(s: Serialized): string | undefined {
  return s?.name ?? s?.id?.[s.id.length - 1];
}

function modelOf(llm: Serialized, extra: Json | undefined, metadata: Json | undefined): string | undefined {
  const inv = (extra?.invocation_params ?? {}) as Json;
  const kw = llm?.kwargs ?? {};
  const cand = metadata?.ls_model_name ?? inv.model ?? inv.model_name ?? inv.modelName ?? kw.model ?? kw.model_name ?? kw.modelName;
  return typeof cand === 'string' ? cand : undefined;
}

/** Extracts token usage from an LLMResult (llmOutput.tokenUsage, estimatedTokenUsage or message usage_metadata). */
export function usageOf(output: unknown): TokenUsage | undefined {
  const o = (output ?? {}) as Json;
  const lo = (o.llmOutput ?? o.llm_output ?? {}) as Json;
  const tu = (lo.tokenUsage ?? lo.estimatedTokenUsage ?? lo.token_usage ?? lo.usage) as Json | undefined;
  if (tu) {
    const input = Number(tu.promptTokens ?? tu.prompt_tokens ?? tu.input_tokens ?? 0);
    const out = Number(tu.completionTokens ?? tu.completion_tokens ?? tu.output_tokens ?? 0);
    if (input || out) return { input, output: out };
  }
  const gens = (o.generations ?? []) as Array<Array<{ message?: { usage_metadata?: Json } }>>;
  let input = 0, out = 0;
  for (const g of gens) for (const c of g ?? []) {
    const um = c?.message?.usage_metadata;
    if (um) { input += Number(um.input_tokens ?? 0); out += Number(um.output_tokens ?? 0); }
  }
  return input || out ? { input, output: out } : undefined;
}

/**
 * LangChain.js / LangGraph.js callback handler that streams runs to AgentCity.
 * Duck-typed: it has `name`, so LangChain uses it directly as a handler without importing @langchain/core.
 * Docs: https://js.langchain.com/docs/concepts/callbacks/ and https://langchain-ai.github.io/langgraphjs/how-tos/streaming/
 */
export class AgentCityCallbackHandler {
  readonly name = 'agentcity';
  /** Needed so that a denied approval actually stops the tool (control real). */
  readonly raiseError = true;
  /** Needed so LangChain waits for the approval decision before running the tool. */
  readonly awaitHandlers = true;
  readonly ignoreLLM = false;
  readonly ignoreChain = false;
  readonly ignoreAgent = false;
  readonly ignoreRetriever = true;
  readonly ignoreCustomEvent = true;
  readonly ignoreRetry = true;

  readonly client: AgentCity;
  private readonly opts: LangGraphHandlerOptions;
  private readonly runs = new Map<string, Run>();
  private readonly plan = new Map<string, PlanNode>();
  private lastNode: string | undefined;
  private rootRunId: string | undefined;

  constructor(opts: LangGraphHandlerOptions = {}) {
    this.opts = opts;
    this.client = opts.client ?? createAgentCity({ ...opts, tool: opts.tool ?? 'langgraph' });
    for (const n of opts.nodes ?? []) this.plan.set(n, { id: n, label: n, state: 'pending' });
  }

  copy(): this { return this; }

  private emitPlan(): void {
    if (this.plan.size > 0) this.client.plan([...this.plan.values()]);
  }

  private setNode(node: string, state: PlanNode['state']): void {
    const prev = this.plan.get(node);
    this.plan.set(node, { ...(prev ?? { id: node, label: node }), state });
    this.emitPlan();
  }

  private start(runId: string, run: Omit<Run, 'stepId' | 't0'>, extra: Json = {}): void {
    const r: Run = { ...run, stepId: newId(), t0: now() };
    this.runs.set(runId, r);
    this.client.emit('step.start', {
      step: { id: r.stepId, action: r.action, category: r.category, ...(r.target ? { target: r.target } : {}), ...extra },
      ...(r.node ? { langgraph: { node: r.node } } : {}),
    });
  }

  private end(runId: string, status: 'ok' | 'error' | 'blocked', summary?: string, extra: Json = {}): Run | undefined {
    const r = this.runs.get(runId);
    if (!r) return undefined;
    this.runs.delete(runId);
    this.client.emit('step.end', {
      step: {
        id: r.stepId, action: r.action, category: r.category, ...(r.target ? { target: r.target } : {}),
        status, durationMs: Math.max(0, Math.round(now() - r.t0)), ...(summary ? { summary: str(summary, 200) } : {}), ...extra,
      },
    });
    return r;
  }

  // ---- chains / graph nodes ----
  async handleChainStart(chain: Serialized, _inputs: unknown, runId: string, parentRunId?: string, _tags?: string[], metadata?: Json, _runType?: string, runName?: string): Promise<void> {
    const node = typeof metadata?.langgraph_node === 'string' ? metadata.langgraph_node : undefined;
    const name = runName ?? serializedName(chain) ?? 'chain';
    if (!parentRunId && !this.rootRunId) {
      this.rootRunId = runId;
      if (this.opts.manageSession !== false) this.client.sessionStart();
      this.emitPlan();
      this.runs.set(runId, { stepId: newId(), action: name, category: 'plan', t0: now(), kind: 'root' });
      return;
    }
    if (node && name === node && !node.startsWith('__')) {
      if (this.opts.handoffs !== false && this.lastNode && this.lastNode !== node) this.client.handoff(node, `${this.lastNode} -> ${node}`);
      this.lastNode = node;
      this.setNode(node, 'active');
      this.start(runId, { action: `node:${node}`, category: 'plan', kind: 'node', node, target: node });
    }
  }

  async handleChainEnd(_outputs: unknown, runId: string): Promise<void> {
    if (runId === this.rootRunId) return this.finishRoot();
    const r = this.end(runId, 'ok');
    if (r?.node) this.setNode(r.node, 'done');
  }

  async handleChainError(err: unknown, runId: string): Promise<void> {
    if (runId === this.rootRunId) return this.finishRoot();
    const denied = err instanceof AgentCityApprovalDeniedError;
    const r = this.end(runId, denied ? 'blocked' : 'error', errMsg(err));
    if (r?.node) this.setNode(r.node, 'failed');
  }

  private async finishRoot(): Promise<void> {
    this.runs.delete(this.rootRunId!);
    this.rootRunId = undefined;
    this.lastNode = undefined;
    if (this.opts.manageSession !== false) await this.client.sessionEnd();
    else await this.client.flush();
  }

  // ---- tools ----
  async handleToolStart(tool: Serialized, input: unknown, runId: string, _parentRunId?: string, _tags?: string[], metadata?: Json, runName?: string): Promise<void> {
    const name = runName ?? serializedName(tool) ?? 'tool';
    const node = typeof metadata?.langgraph_node === 'string' ? metadata.langgraph_node : undefined;
    const target = str(input);
    let parsed: unknown = input;
    if (typeof input === 'string') { try { parsed = JSON.parse(input); } catch { parsed = input; } }
    if (this.opts.requireApprovalFor?.(name, parsed)) {
      const decision = await this.client.requestApproval({ action: name, category: categorize(name), ...(target ? { target } : {}), reason: 'requireApprovalFor' });
      if (decision === 'deny') {
        const stepId = newId();
        this.client.emit('step.end', { step: { id: stepId, action: name, category: categorize(name), ...(target ? { target } : {}), status: 'blocked', summary: 'Denied by AgentCity' } });
        throw new AgentCityApprovalDeniedError(name);
      }
    }
    this.start(runId, { action: name, category: categorize(name), kind: 'tool', ...(target ? { target } : {}), ...(node ? { node } : {}) });
  }

  async handleToolEnd(output: unknown, runId: string): Promise<void> {
    const content = (output as { content?: unknown } | undefined)?.content ?? output;
    this.end(runId, 'ok', str(content, 200));
  }

  async handleToolError(err: unknown, runId: string): Promise<void> {
    this.end(runId, 'error', errMsg(err));
  }

  // ---- LLMs ----
  async handleLLMStart(llm: Serialized, _prompts: unknown, runId: string, _parentRunId?: string, extraParams?: Json, _tags?: string[], metadata?: Json): Promise<void> {
    const model = modelOf(llm, extraParams, metadata);
    const node = typeof metadata?.langgraph_node === 'string' ? metadata.langgraph_node : undefined;
    this.start(runId, { action: 'llm', category: 'other', kind: 'llm', ...(model ? { model, target: model } : {}), ...(node ? { node } : {}) }, model ? { model } : {});
  }

  async handleChatModelStart(llm: Serialized, messages: unknown, runId: string, parentRunId?: string, extraParams?: Json, tags?: string[], metadata?: Json): Promise<void> {
    return this.handleLLMStart(llm, messages, runId, parentRunId, extraParams, tags, metadata);
  }

  async handleLLMEnd(output: unknown, runId: string): Promise<void> {
    const r = this.runs.get(runId);
    const usage = usageOf(output);
    const model = r?.model;
    const cost = usage ? estimateLlmCost(model, usage, this.opts.pricing ?? DEFAULT_PRICING) : undefined;
    this.end(runId, 'ok', undefined, {
      ...(model ? { model } : {}),
      ...(usage ? { tokens: { input: usage.input, output: usage.output } } : {}),
      ...(cost !== undefined ? { costUsd: cost } : {}),
    });
    if (usage) {
      this.client.metric({ name: 'tokens.input', value: usage.input, unit: 'tokens' });
      this.client.metric({ name: 'tokens.output', value: usage.output, unit: 'tokens' });
    }
    if (cost !== undefined) this.client.metric({ name: 'cost', value: cost, unit: 'usd' });
  }

  async handleLLMError(err: unknown, runId: string): Promise<void> {
    this.end(runId, 'error', errMsg(err));
  }
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function createLangGraphHandler(opts: LangGraphHandlerOptions = {}): AgentCityCallbackHandler {
  return new AgentCityCallbackHandler(opts);
}
