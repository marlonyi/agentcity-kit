import { newId, type Lesson, type PlanNode } from '@agent-city/spec';
import type { AgentCity } from './client.js';

/**
 * Orchestrate (Team): a provider-neutral director that routes tasks to specialists
 * by skills, cost and quality. `Specialist.run` is supplied by the user (any provider
 * or tool); this module never calls a model itself.
 */

export type SpecialistRole = 'researcher' | 'coder' | 'tester' | 'reviewer' | (string & {});

export type TaskResult = {
  ok: boolean;
  output?: unknown;
  summary?: string;
  /** Real tokens used; if absent, the estimate is used for cost. */
  tokens?: number;
  /** Real cost; overrides the token-based estimate. */
  costUsd?: number;
  /** Stored only if present (the specialist claims it passed tests). */
  verifiedLesson?: { text: string; evidence: string; tags?: string[] };
  error?: string;
};

export type TaskContext = {
  goal: string;
  lessons: Lesson[];
  /** Results of the tasks this one depends on. */
  deps: Record<string, TaskResult>;
  signal: AbortSignal;
  attempt: number;
};

export type TaskSpec = {
  id: string;
  label: string;
  needs: string[];
  dependsOn?: string[];
  estimatedTokens?: number;
  minQuality?: number;
  requiresApproval?: boolean;
};

export type Specialist = {
  id: string;
  role: SpecialistRole;
  model: string;
  provider?: string;
  costPer1kTokensUsd?: number;
  quality?: number;
  skills: string[];
  run(task: TaskSpec, ctx: TaskContext): Promise<TaskResult>;
};

export type Router = (task: TaskSpec, candidates: Specialist[], exclude: ReadonlySet<string>) => Specialist | undefined;

export type DirectorOptions = {
  agentcity: AgentCity;
  specialists: Specialist[];
  router?: Router;
  budgetUsd?: number;
  maxParallel?: number;
  /** Retry a failed task on another specialist (by quality). Default true. */
  fallback?: boolean;
  /** Tokens assumed when a task has no estimate. Default 1000. */
  defaultTokens?: number;
};

export type DirectorResult = {
  results: Record<string, TaskResult & { specialistId?: string }>;
  costUsd: number;
  plan: PlanNode[];
  pruned: { id: string; reason: string }[];
  failed: { id: string; reason: string }[];
};

export type Director = {
  run(goal: string, tasks: TaskSpec[]): Promise<DirectorResult>;
  prune(taskId: string, reason?: string): void;
  cancel(): void;
};

export class DependencyCycleError extends Error {
  constructor(public readonly cycle: string[]) {
    super(`Dependency cycle: ${cycle.join(' -> ')}`);
    this.name = 'DependencyCycleError';
  }
}

export function estimateCost(s: Specialist, tokens: number): number {
  return ((s.costPer1kTokensUsd ?? 0) * tokens) / 1000;
}

function covers(s: Specialist, t: TaskSpec): boolean {
  return t.needs.every((n) => s.skills.includes(n)) && (s.quality ?? 0.5) >= (t.minQuality ?? 0);
}

/** Cheapest specialist covering skills and minQuality; ties broken by higher quality. */
export const defaultRouter: Router = (task, candidates, exclude) => {
  const tokens = task.estimatedTokens ?? 1000;
  return candidates
    .filter((s) => !exclude.has(s.id) && covers(s, task))
    .sort((a, b) => estimateCost(a, tokens) - estimateCost(b, tokens) || (b.quality ?? 0.5) - (a.quality ?? 0.5))[0];
};

/** Fallback: best quality among remaining covering specialists. */
function fallbackRouter(task: TaskSpec, candidates: Specialist[], exclude: ReadonlySet<string>): Specialist | undefined {
  return candidates
    .filter((s) => !exclude.has(s.id) && covers(s, task))
    .sort((a, b) => (b.quality ?? 0.5) - (a.quality ?? 0.5))[0];
}

/** Validates the DAG; throws DependencyCycleError or Error on unknown deps. */
export function checkDag(tasks: TaskSpec[]): void {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  if (byId.size !== tasks.length) throw new Error('Duplicate task id');
  for (const t of tasks) for (const d of t.dependsOn ?? []) if (!byId.has(d)) throw new Error(`Task ${t.id} depends on unknown ${d}`);
  const color = new Map<string, 1 | 2>();
  const stack: string[] = [];
  const visit = (id: string): void => {
    color.set(id, 1);
    stack.push(id);
    for (const d of byId.get(id)!.dependsOn ?? []) {
      if (color.get(d) === 1) throw new DependencyCycleError([...stack.slice(stack.indexOf(d)), d]);
      if (!color.has(d)) visit(d);
    }
    stack.pop();
    color.set(id, 2);
  };
  for (const t of tasks) if (!color.has(t.id)) visit(t.id);
}

export function createDirector(opts: DirectorOptions): Director {
  const ac = opts.agentcity;
  const router = opts.router ?? defaultRouter;
  const maxParallel = Math.max(1, opts.maxParallel ?? 2);
  const useFallback = opts.fallback ?? true;
  const defTokens = opts.defaultTokens ?? 1000;
  const controller = new AbortController();
  const externallyPruned = new Map<string, string>();
  let wake: (() => void) | undefined;

  function prune(taskId: string, reason = 'pruned by user'): void {
    externallyPruned.set(taskId, reason);
    wake?.();
  }
  function cancel(): void {
    controller.abort();
    wake?.();
  }

  async function run(goal: string, tasks: TaskSpec[]): Promise<DirectorResult> {
    checkDag(tasks);
    const nodes = new Map<string, PlanNode>(tasks.map((t) => [t.id, { id: t.id, label: t.label, state: 'pending', confidence: 0.5 }]));
    const results: DirectorResult['results'] = {};
    const pruned: DirectorResult['pruned'] = [];
    const failed: DirectorResult['failed'] = [];
    let spent = 0;
    let reserved = 0;
    const publish = () => ac.plan([...nodes.values()].map((n) => ({ ...n })));
    const setNode = (id: string, patch: Partial<PlanNode>) => { nodes.set(id, { ...nodes.get(id)!, ...patch }); publish(); };
    const terminal = (id: string) => ['done', 'failed', 'pruned'].includes(nodes.get(id)!.state);
    const markPruned = (id: string, reason: string) => {
      if (terminal(id)) return;
      pruned.push({ id, reason });
      setNode(id, { state: 'pruned', reason });
    };
    publish();

    const running = new Set<Promise<void>>();
    const startedIds = new Set<string>();

    async function execute(t: TaskSpec): Promise<void> {
      const tokens = t.estimatedTokens ?? defTokens;
      const tried = new Set<string>();
      let spec = router(t, opts.specialists, tried);
      if (!spec) { markPruned(t.id, 'no specialist covers required skills/quality'); return; }

      if (t.requiresApproval) {
        const d = await ac.requestApproval({ action: 'Task', target: t.label, category: 'other', reason: `Director assigns to ${spec.id}` });
        if (d === 'deny') { markPruned(t.id, 'approval denied'); return; }
      }
      const lessons = await ac.lesson.recall(t.label);
      const deps = Object.fromEntries((t.dependsOn ?? []).map((d) => [d, results[d]!]));

      let attempt = 0;
      let lastError = 'failed';
      while (spec) {
        if (controller.signal.aborted || externallyPruned.has(t.id)) { markPruned(t.id, externallyPruned.get(t.id) ?? 'cancelled'); return; }
        const est = estimateCost(spec, tokens);
        if (opts.budgetUsd !== undefined && spent + reserved + est > opts.budgetUsd + 1e-12) {
          markPruned(t.id, `budget exceeded: needs $${est.toFixed(4)}, remaining $${Math.max(0, opts.budgetUsd - spent - reserved).toFixed(4)}`);
          return;
        }
        reserved += est;
        attempt++;
        tried.add(spec.id);
        const s = spec;
        setNode(t.id, { state: 'active', assignee: s.id, model: s.model, confidence: s.quality ?? 0.5 });
        ac.handoff(s.id, `${t.label} -> ${s.role} (${s.model})`);
        const agent = { id: s.id, role: s.role, model: s.model, parentId: ac.agentId };
        const stepId = newId();
        const baseStep = { id: stepId, action: `Task:${s.role}`, category: 'other', target: t.label };
        ac.emit('step.start', { agent, step: { ...baseStep, costUsd: est } });
        const t0 = performance.now();
        let r: TaskResult;
        try {
          r = await s.run(t, { goal, lessons, deps, signal: controller.signal, attempt });
        } catch (err) {
          r = { ok: false, error: err instanceof Error ? err.message : String(err) };
        }
        reserved -= est;
        const cost = r.costUsd ?? (r.tokens !== undefined ? estimateCost(s, r.tokens) : est);
        spent += cost;
        const summary = (r.summary ?? r.error ?? '').slice(0, 200);
        ac.emit('step.end', {
          agent,
          step: { ...baseStep, status: r.ok ? 'ok' : 'error', costUsd: cost, durationMs: Math.round(performance.now() - t0), ...(summary ? { summary } : {}) },
        });
        if (r.ok) {
          results[t.id] = { ...r, specialistId: s.id };
          if (externallyPruned.has(t.id)) { markPruned(t.id, externallyPruned.get(t.id)!); return; }
          setNode(t.id, { state: 'done', confidence: s.quality ?? 0.5 });
          if (r.verifiedLesson) {
            await ac.lesson.write({ text: r.verifiedLesson.text, evidence: r.verifiedLesson.evidence, verified: true, ...(r.verifiedLesson.tags ? { tags: r.verifiedLesson.tags } : {}) });
          }
          return;
        }
        lastError = r.error ?? 'failed';
        results[t.id] = { ...r, specialistId: s.id };
        spec = useFallback && !controller.signal.aborted ? fallbackRouter(t, opts.specialists, tried) : undefined;
      }
      failed.push({ id: t.id, reason: lastError });
      setNode(t.id, { state: 'failed', reason: lastError, confidence: 0 });
    }

    for (;;) {
      if (controller.signal.aborted) for (const t of tasks) if (nodes.get(t.id)!.state === 'pending') markPruned(t.id, 'cancelled');
      for (const [id, reason] of externallyPruned) if (nodes.has(id) && nodes.get(id)!.state === 'pending') markPruned(id, reason);
      // Propagate: a task whose dependency did not finish 'done' is pruned.
      let changed = true;
      while (changed) {
        changed = false;
        for (const t of tasks) {
          if (nodes.get(t.id)!.state !== 'pending') continue;
          const bad = (t.dependsOn ?? []).find((d) => ['failed', 'pruned'].includes(nodes.get(d)!.state));
          if (bad) { markPruned(t.id, `dependency ${bad} not completed`); changed = true; }
        }
      }
      const ready = tasks.filter((t) => nodes.get(t.id)!.state === 'pending' && !startedIds.has(t.id)
        && (t.dependsOn ?? []).every((d) => nodes.get(d)!.state === 'done'));
      for (const t of ready) {
        if (running.size >= maxParallel) break;
        startedIds.add(t.id);
        const p: Promise<void> = execute(t).finally(() => { running.delete(p); });
        running.add(p);
      }
      if (running.size === 0) break;
      await Promise.race([...running, new Promise<void>((r) => { wake = r; })]);
      wake = undefined;
    }

    ac.metric({ name: 'director.costUsd', value: spent, unit: 'usd' });
    await ac.flush();
    return { results, costUsd: spent, plan: [...nodes.values()], pruned, failed };
  }
  return { run, prune, cancel };
}
