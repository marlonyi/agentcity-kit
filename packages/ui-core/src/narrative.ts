import type { Checkpoint, StepCategory } from '@agent-city/spec';
import type { TimelineEntry, TimelineStatus } from './derive.js';
import { t } from './i18n.js';
import type { Lang } from './state.js';

export type TimelineFilter = { category?: StepCategory | 'all'; agentId?: string | 'all'; status?: TimelineStatus | 'all' };

export function filterTimeline(entries: TimelineEntry[], f: TimelineFilter = {}): TimelineEntry[] {
  return entries.filter((e) =>
    (!f.category || f.category === 'all' || e.category === f.category) &&
    (!f.agentId || f.agentId === 'all' || e.agentId === f.agentId) &&
    (!f.status || f.status === 'all' || e.status === f.status));
}

/** A "turn": consecutive entries of the same agent. */
export type TimelineGroup = {
  id: string;
  agentId: string;
  entries: TimelineEntry[];
  startTs: string;
  endTs: string;
  /** Worst status in the group (error > blocked > running > cancelled > ok). */
  status?: TimelineStatus;
};

const SEVERITY: Record<TimelineStatus, number> = { ok: 0, cancelled: 1, running: 2, blocked: 3, error: 4 };

export function groupTimeline(entries: TimelineEntry[]): TimelineGroup[] {
  const out: TimelineGroup[] = [];
  for (const e of entries) {
    const last = out[out.length - 1];
    if (last && last.agentId === e.agentId) {
      last.entries.push(e);
      last.endTs = e.ts;
    } else {
      out.push({ id: `g-${e.id}`, agentId: e.agentId, entries: [e], startTs: e.ts, endTs: e.ts });
    }
  }
  for (const g of out) {
    let worst: TimelineStatus | undefined;
    for (const e of g.entries) if (e.status && (!worst || SEVERITY[e.status] > SEVERITY[worst])) worst = e.status;
    g.status = worst;
  }
  return out;
}

const shortPath = (s: string, max = 48) => (s.length > max ? '…' + s.slice(s.length - max + 1) : s);

/** Verb key for an entry: by event kind, then by action (Edit vs Write) and category. */
export function narrativeVerbKey(e: Pick<TimelineEntry, 'kind' | 'category' | 'action' | 'status'>): string {
  switch (e.kind) {
    case 'step.start':
    case 'step.end': {
      const a = (e.action ?? '').toLowerCase();
      if (e.category === 'write') return a.includes('edit') ? 'verb.edit' : 'verb.write';
      if (e.category === 'communicate' && (a === 'task' || a.includes('agent'))) return 'verb.delegate';
      return `verb.${e.category ?? 'other'}`;
    }
    case 'approval.request': return 'verb.approvalRequest';
    case 'approval.result': return e.status === 'blocked' ? 'verb.approvalDenied' : 'verb.approvalAllowed';
    case 'plan.update': return 'verb.plan';
    case 'lesson.recall': return 'verb.lessonRecall';
    case 'lesson.write': return 'verb.lessonWrite';
    case 'handoff': return 'verb.handoff';
    case 'session.start': return 'verb.sessionStart';
    case 'session.end': return 'verb.sessionEnd';
    default: return 'verb.unknown';
  }
}

export type Narration = { agent: string; verb: string; object?: string; sentence: string };

/** "coder-1 editó src/cart.ts". Unknown kinds and categories never throw. */
export function narrate(e: TimelineEntry, lang: Lang = 'es'): Narration {
  const verb = t(narrativeVerbKey(e), lang, { action: e.action ?? e.kind });
  const object = e.target ? shortPath(e.target) : e.kind.startsWith('lesson.') ? e.summary : undefined;
  const sentence = [e.agentId, verb, object].filter(Boolean).join(' ');
  return { agent: e.agentId, verb, object, sentence };
}

/** Checkpoint keyed by the eventId of the write step it precedes. */
export function checkpointsByEvent(cps: Checkpoint[] | undefined): Map<string, Checkpoint> {
  return new Map((cps ?? []).map((c) => [c.eventId, c]));
}
