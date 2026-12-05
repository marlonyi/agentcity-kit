import type { PendingApproval } from '@agent-city/spec';

/** Minimal shape needed from a pending approval, validated defensively (the engine may be another version). */
export type ApprovalSummary = { requestId: string; action: string; target?: string; tool?: string; createdAt: string };

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

/** Parses the body of GET /approvals. Invalid entries are dropped, never thrown. */
export function parseApprovals(body: unknown): ApprovalSummary[] {
  if (!Array.isArray(body)) return [];
  const out: ApprovalSummary[] = [];
  for (const raw of body as Partial<PendingApproval>[]) {
    if (!raw || typeof raw !== 'object') continue;
    const requestId = str(raw.requestId);
    if (!requestId) continue;
    const ev = (raw.event ?? {}) as Record<string, unknown>;
    const step = (ev.step ?? {}) as Record<string, unknown>;
    const source = (ev.source ?? {}) as Record<string, unknown>;
    const item: ApprovalSummary = { requestId, action: str(step.action) ?? 'tool', createdAt: str(raw.createdAt) ?? new Date(0).toISOString() };
    const target = str(step.target);
    const tool = str(source.tool);
    if (target) item.target = target;
    if (tool) item.tool = tool;
    out.push(item);
  }
  return out;
}

/** Approvals present now that were not in the previous poll: these get a native notification. */
export function newApprovals(prev: ReadonlySet<string>, current: ApprovalSummary[]): ApprovalSummary[] {
  return current.filter((a) => !prev.has(a.requestId));
}

/** URL of the approval gate in the control room. Opening it only shows the gate: it never decides. */
export function approvalGateUrl(base: string, requestId?: string): string {
  const u = new URL('/', base);
  u.searchParams.set('view', 'control');
  if (requestId) u.searchParams.set('approval', requestId);
  return u.toString();
}
