import type { AgentEvent, PendingApproval, PlanNode, StepCategory } from '@agent-city/spec';
import { STEP_CATEGORIES } from '@agent-city/spec';

export type AgentActivity =
  | { kind: 'idle' }
  | { kind: 'step'; category: StepCategory; action: string; target?: string; since: string }
  | { kind: 'waiting'; requestId: string; action?: string; target?: string }
  | { kind: 'blocked'; action?: string; reason?: string }
  | { kind: 'done' };

export type AgentView = {
  id: string;
  role?: string;
  model?: string;
  parentId?: string;
  activity: AgentActivity;
  lastEventAt: string;
  stepCount: number;
  errorCount: number;
  firstEventAt: string;
  /** Status of the last finished step. */
  lastStatus?: 'ok' | 'error' | 'blocked' | 'cancelled';
  /** Last action and target, kept after the step ends (for bubbles and narration). */
  lastAction?: string;
  lastTarget?: string;
  /** Last tool calls, oldest first (at most RECENT_MAX): the "terminal" of the agent. */
  recent?: RecentStep[];
};

export type RecentStep = { action: string; target?: string; status: 'running' | 'ok' | 'error' | 'blocked' | 'cancelled' };
export const RECENT_MAX = 6;

function pushRecent(a: AgentView, step: RecentStep): void {
  const list = (a.recent ??= []);
  list.push(step);
  if (list.length > RECENT_MAX) list.splice(0, list.length - RECENT_MAX);
}

/** Unknown categories go to the generic station ('other'). */
export function safeCategory(c: string | undefined): StepCategory {
  return c && (STEP_CATEGORIES as readonly string[]).includes(c) ? (c as StepCategory) : 'other';
}

/** Derives agents and their current activity from an ordered event list. Never throws on unknown kinds. */
export function deriveAgents(events: AgentEvent[], pending: PendingApproval[] = []): AgentView[] {
  const map = new Map<string, AgentView>();
  let ended = false;
  for (const ev of events) {
    const id = ev.agent?.id ?? 'unknown';
    let a = map.get(id);
    if (!a) {
      a = { id, activity: { kind: 'idle' }, lastEventAt: ev.ts, firstEventAt: ev.ts, stepCount: 0, errorCount: 0 };
      map.set(id, a);
    }
    a.role = ev.agent?.role ?? a.role;
    a.model = ev.agent?.model ?? a.model;
    a.parentId = ev.agent?.parentId ?? a.parentId;
    a.lastEventAt = ev.ts;
    switch (ev.kind) {
      case 'step.start':
        a.stepCount++;
        a.activity = { kind: 'step', category: safeCategory(ev.step?.category), action: ev.step?.action ?? '?', target: ev.step?.target, since: ev.ts };
        a.lastAction = ev.step?.action ?? a.lastAction;
        a.lastTarget = ev.step?.target ?? a.lastTarget;
        pushRecent(a, { action: ev.step?.action ?? '?', ...(ev.step?.target ? { target: ev.step.target } : {}), status: 'running' });
        break;
      case 'step.end': {
        if (ev.step?.status === 'error') a.errorCount++;
        const status = ev.step?.status ?? 'ok';
        const open = [...(a.recent ?? [])].reverse().find((r) => r.status === 'running' && r.action === ev.step?.action);
        if (open) open.status = status;
        else if (status !== 'ok' && ev.step?.action) pushRecent(a, { action: ev.step.action, ...(ev.step.target ? { target: ev.step.target } : {}), status });
        a.lastStatus = ev.step?.status ?? 'ok';
        a.activity = ev.step?.status === 'blocked'
          ? { kind: 'blocked', action: ev.step?.action, reason: ev.step?.summary }
          : { kind: 'idle' };
        break;
      }
      case 'approval.request':
        a.activity = { kind: 'waiting', requestId: ev.approval?.requestId ?? '', action: ev.step?.action, target: ev.step?.target };
        break;
      case 'approval.result':
        a.activity = ev.approval?.decision === 'deny'
          ? { kind: 'blocked', action: ev.step?.action, reason: ev.approval?.reason }
          : { kind: 'idle' };
        break;
      case 'session.end':
        ended = true;
        break;
      default:
        break;
    }
  }
  if (ended) for (const a of map.values()) a.activity = { kind: 'done' };
  else {
    for (const p of pending) {
      const a = map.get(p.event?.agent?.id);
      if (a) a.activity = { kind: 'waiting', requestId: p.requestId, action: p.event.step?.action, target: p.event.step?.target };
    }
  }
  return [...map.values()];
}

/** The latest plan.update wins. */
export function derivePlan(events: AgentEvent[]): PlanNode[] {
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i]!;
    if (ev.kind === 'plan.update' && ev.plan) return ev.plan.nodes;
  }
  return [];
}

export type PlanTreeNode = PlanNode & { children: PlanTreeNode[] };

export function planTree(nodes: PlanNode[]): PlanTreeNode[] {
  const map = new Map<string, PlanTreeNode>();
  for (const n of nodes) map.set(n.id, { ...n, children: [] });
  const roots: PlanTreeNode[] = [];
  for (const n of map.values()) {
    const parent = n.parentId ? map.get(n.parentId) : undefined;
    if (parent && parent !== n) parent.children.push(n);
    else roots.push(n);
  }
  return roots;
}

export type TimelineStatus = 'ok' | 'error' | 'blocked' | 'cancelled' | 'running';

export type TimelineEntry = {
  id: string;
  ts: string;
  kind: string;
  agentId: string;
  category?: StepCategory;
  action?: string;
  target?: string;
  status?: TimelineStatus;
  durationMs?: number;
  summary?: string;
  /** Index of the last event that contributed to this entry. */
  index: number;
};

/** Collapses step.start/step.end pairs into a single entry. */
export function deriveTimeline(events: AgentEvent[]): TimelineEntry[] {
  const out: TimelineEntry[] = [];
  const open = new Map<string, TimelineEntry>();
  events.forEach((ev, index) => {
    const base: TimelineEntry = {
      id: ev.id, ts: ev.ts, kind: ev.kind, agentId: ev.agent?.id ?? 'unknown', index,
      category: ev.step ? safeCategory(ev.step.category) : undefined,
      action: ev.step?.action, target: ev.step?.target,
      summary: ev.step?.summary ?? ev.approval?.reason ?? ev.lesson?.text,
    };
    const key = `${base.agentId}:${base.action ?? ''}`;
    if (ev.kind === 'step.start') {
      base.status = 'running';
      out.push(base);
      open.set(key, base);
      return;
    }
    if (ev.kind === 'step.end') {
      const started = open.get(key);
      if (started) {
        open.delete(key);
        started.status = ev.step?.status ?? 'ok';
        const d = ev.step?.durationMs ?? Date.parse(ev.ts) - Date.parse(started.ts);
        started.durationMs = Number.isFinite(d) ? d : undefined;
        started.summary = ev.step?.summary ?? started.summary;
        started.target = started.target ?? ev.step?.target;
        started.index = index;
        return;
      }
      base.status = ev.step?.status ?? 'ok';
      base.durationMs = ev.step?.durationMs;
    }
    if (ev.kind === 'approval.result') base.status = ev.approval?.decision === 'deny' ? 'blocked' : 'ok';
    out.push(base);
  });
  return out;
}
