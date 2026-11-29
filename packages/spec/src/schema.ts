import { z } from 'zod';

export const SPEC_VERSION = '0.1' as const;
export const SUPPORTED_VERSIONS = ['0.1'] as const;

export const EVENT_KINDS = [
  'session.start', 'session.end', 'plan.update', 'step.start', 'step.end',
  'approval.request', 'approval.result', 'lesson.recall', 'lesson.write', 'handoff', 'metric',
] as const;
export const STEP_CATEGORIES = ['search', 'read', 'write', 'execute', 'test', 'plan', 'communicate', 'other'] as const;
export const STEP_STATUSES = ['ok', 'error', 'blocked', 'cancelled'] as const;
export const PLAN_STATES = ['pending', 'active', 'done', 'failed', 'pruned'] as const;

export type EventKind = (typeof EVENT_KINDS)[number];
export type StepCategory = (typeof STEP_CATEGORIES)[number];

/** Unknown categories collapse to 'other' (spec rule). */
const category = z.string().transform((c): StepCategory =>
  (STEP_CATEGORIES as readonly string[]).includes(c) ? (c as StepCategory) : 'other');

export const PlanNodeSchema = z.object({
  id: z.string(),
  parentId: z.string().optional(),
  label: z.string(),
  state: z.enum(PLAN_STATES),
  confidence: z.number().min(0).max(1).optional(),
  reversible: z.boolean().optional(),
}).passthrough();

/** Protocol 0.5: teammate handle (team city): 1-40 letters, digits, '_', '.' or '-'. */
export const PEER_HANDLE_RE = /^[\p{L}\p{N}_.-]{1,40}$/u;

export const StepSchema = z.object({
  action: z.string(),
  category,
  target: z.string().optional(),
  status: z.enum(STEP_STATUSES).optional(),
  reversible: z.boolean().optional(),
  confidence: z.number().min(0).max(1).optional(),
  durationMs: z.number().nonnegative().optional(),
  costUsd: z.number().nonnegative().optional(),
  summary: z.string().max(200).optional(),
}).passthrough();

export const AgentEventSchema = z.object({
  v: z.enum(SUPPORTED_VERSIONS),
  id: z.string().min(1),
  ts: z.string().datetime({ offset: true }),
  source: z.object({ tool: z.string(), version: z.string().optional() }).passthrough(),
  session: z.object({
    id: z.string(), parentId: z.string().optional(), cwd: z.string().optional(), project: z.string().optional(),
  }).passthrough(),
  agent: z.object({
    id: z.string(), role: z.string().optional(), model: z.string().optional(), parentId: z.string().optional(),
  }).passthrough(),
  /** Unknown kinds are kept as raw strings; consumers must not fail on them. */
  kind: z.string(),
  step: StepSchema.optional(),
  plan: z.object({ nodes: z.array(PlanNodeSchema) }).passthrough().optional(),
  approval: z.object({
    requestId: z.string(),
    decision: z.enum(['allow', 'deny']).optional(),
    by: z.string().optional(),
    reason: z.string().optional(),
  }).passthrough().optional(),
  lesson: z.object({
    id: z.string(), text: z.string(), evidence: z.string().optional(), score: z.number().optional(),
  }).passthrough().optional(),
  /** Protocol 0.5: set only on events received from a teammate's engine (team city). Never stored. */
  peer: z.object({ handle: z.string().regex(PEER_HANDLE_RE) }).passthrough().optional(),
}).passthrough();

export type AgentEvent = z.infer<typeof AgentEventSchema>;
export type AgentEventInput = z.input<typeof AgentEventSchema>;
export type PlanNode = z.infer<typeof PlanNodeSchema>;
export type Step = z.infer<typeof StepSchema>;

export function isKnownKind(kind: string): kind is EventKind {
  return (EVENT_KINDS as readonly string[]).includes(kind);
}

export type ParseResult = { ok: true; event: AgentEvent } | { ok: false; error: string };

/** Validates and normalizes an event. Never throws. */
export function parseEvent(input: unknown): ParseResult {
  const r = AgentEventSchema.safeParse(input);
  if (r.success) return { ok: true, event: r.data };
  return { ok: false, error: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
}
