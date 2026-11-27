import type { AgentEvent, Lesson, LessonInput } from '@agentcity/spec';
import { deriveTimeline } from './derive.js';
import { getCurrentClient, type EngineClient } from './connection.js';
import { agentCityStore, type AgentCityStore } from './store.js';

export type MemoryMetrics = {
  lessonCount: number;
  /** Mean score (0 when there are no lessons). */
  avgScore: number;
  totalUses: number;
  /**
   * Estimate: distinct (session, target) pairs where, after a lesson.recall in that session, a step
   * on `target` ended ok, and an earlier step on the same target had failed (any session, before the recall).
   */
  repeatedErrorsAvoided: number;
};

export function memoryMetrics(lessons: Lesson[], eventsBySession: Record<string, AgentEvent[]>): MemoryMetrics {
  const lessonCount = lessons.length;
  const avgScore = lessonCount ? lessons.reduce((a, l) => a + (Number.isFinite(l.score) ? l.score : 0), 0) / lessonCount : 0;
  const totalUses = lessons.reduce((a, l) => a + (Number.isFinite(l.uses) ? l.uses : 0), 0);

  // Earliest failure time per target, across every loaded session.
  const timelines = Object.entries(eventsBySession).map(([sid, evs]) => ({ sid, evs, tl: deriveTimeline(evs) }));
  const failures = new Map<string, string[]>();
  for (const { tl } of timelines) {
    for (const e of tl) {
      if (e.status === 'error' && e.target) {
        const list = failures.get(e.target) ?? [];
        list.push(e.ts);
        failures.set(e.target, list);
      }
    }
  }
  const avoided = new Set<string>();
  for (const { sid, evs, tl } of timelines) {
    const recalls = evs.filter((e) => e.kind === 'lesson.recall').map((e) => e.ts);
    if (!recalls.length) continue;
    const firstRecall = recalls.reduce((a, b) => (a < b ? a : b));
    for (const e of tl) {
      if (e.status !== 'ok' || !e.target || e.ts < firstRecall) continue;
      const fails = failures.get(e.target);
      if (fails?.some((f) => f < firstRecall)) avoided.add(`${sid}\u0000${e.target}`);
    }
  }
  return { lessonCount, avgScore, totalUses, repeatedErrorsAvoided: avoided.size };
}

export type LessonDraft = { text: string; evidence: string; verified: boolean; project?: string; tags?: string };
export type LessonProblem = 'text' | 'evidence' | 'verified';

/** Client-side mirror of the engine rule (principle 5): text, evidence and verified=true are required. */
export function lessonDraftProblems(d: LessonDraft): LessonProblem[] {
  const out: LessonProblem[] = [];
  if (!d.text.trim()) out.push('text');
  if (!d.evidence.trim()) out.push('evidence');
  if (d.verified !== true) out.push('verified');
  return out;
}

export function draftToInput(d: LessonDraft, tool = 'agentcity-ui'): LessonInput {
  const tags = (d.tags ?? '').split(',').map((t) => t.trim()).filter(Boolean);
  return {
    text: d.text.trim(), evidence: d.evidence.trim(), verified: d.verified, source: { tool },
    ...(d.project?.trim() ? { project: d.project.trim() } : {}),
    ...(tags.length ? { tags } : {}),
  };
}

type Deps = { store?: AgentCityStore; client?: EngineClient };
const deps = (d: Deps) => ({ store: d.store ?? agentCityStore, client: d.client ?? getCurrentClient() });

/** Loads lessons into the store. Never throws (status becomes 'error'). */
export async function refreshLessons(q?: string, project?: string, d: Deps = {}): Promise<void> {
  const { store, client } = deps(d);
  if (!client?.listLessons) { store.getState().setLessons(store.getState().lessons, 'ready'); return; }
  store.getState().setLessonsStatus('loading');
  try {
    const list = await client.listLessons(q, project);
    store.getState().setLessons(Array.isArray(list) ? list : [], 'ready');
  } catch {
    store.getState().setLessonsStatus('error');
  }
}

/** Validates locally, then POSTs. Throws on local problems or with the engine error message. */
export async function submitLesson(draft: LessonDraft, d: Deps = {}): Promise<Lesson> {
  const { store, client } = deps(d);
  const problems = lessonDraftProblems(draft);
  if (problems.length) throw new Error(`invalid lesson: ${problems.join(', ')}`);
  if (!client?.addLesson) throw new Error('engine unavailable');
  const lesson = await client.addLesson(draftToInput(draft));
  store.getState().upsertLesson(lesson);
  return lesson;
}

export async function sendLessonFeedback(id: string, helped: boolean, d: Deps = {}): Promise<void> {
  const { store, client } = deps(d);
  if (!client?.lessonFeedback) return;
  try {
    store.getState().upsertLesson(await client.lessonFeedback(id, helped));
  } catch {
    /* keep UI stable */
  }
}

/** GET /sessions into the store (without changing the selection). */
export async function refreshSessions(d: Deps = {}): Promise<void> {
  const { store, client } = deps(d);
  if (!client?.listSessions) return;
  try {
    const list = await client.listSessions();
    if (Array.isArray(list)) store.getState().mergeSessions(list);
  } catch {
    /* engine down: keep what we have */
  }
}

/** Selects a session, loads its full event log and parks the cursor at the start (paused). */
export async function openReplay(sessionId: string, d: Deps = {}): Promise<void> {
  const { store, client } = deps(d);
  store.getState().selectSession(sessionId);
  try {
    await client?.loadSession(sessionId);
  } catch {
    /* show whatever is in memory */
  }
  const n = store.getState().events[sessionId]?.length ?? 0;
  if (store.getState().selectedSessionId === sessionId) store.getState().setCursor(n > 1 ? 0 : null);
}
