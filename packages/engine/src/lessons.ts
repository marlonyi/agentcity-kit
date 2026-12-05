import { createEvent, redactDeep, type AgentEvent, type Lesson, type LessonPatch } from '@agent-city/spec';
import type { Store } from './store.js';

export type LessonRouteResult = { status: number; data: unknown };
export type LessonRouteDeps = {
  store: Store;
  /** Validates, redacts, stores and broadcasts an event (the engine's ingest). */
  emit: (ev: AgentEvent) => void;
};

const FORBIDDEN = ['evidence', 'verified', 'source', 'score', 'uses', 'id', 'createdAt', 'updatedAt'] as const;
const err = (status: number, error: string): LessonRouteResult => ({ status, data: { error } });

/** Validates a PATCH body. Returns the patch or an error message. Evidence and verified can never change (principle 5). */
export function parseLessonPatch(body: unknown): LessonPatch | string {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'body must be an object';
  const b = body as Record<string, unknown>;
  const bad = FORBIDDEN.filter((k) => k in b);
  if (bad.length) return `cannot change: ${bad.join(', ')}`;
  const unknown = Object.keys(b).filter((k) => !['text', 'tags', 'project'].includes(k));
  if (unknown.length) return `unknown fields: ${unknown.join(', ')}`;
  const out: LessonPatch = {};
  if ('text' in b) {
    if (typeof b.text !== 'string' || !b.text.trim()) return 'text must be a non-empty string';
    out.text = b.text.trim();
  }
  if ('tags' in b) {
    if (!Array.isArray(b.tags) || !b.tags.every((t) => typeof t === 'string')) return 'tags must be strings';
    out.tags = [...new Set(b.tags.map((t) => t.trim()).filter(Boolean))];
  }
  if ('project' in b) {
    if (b.project !== null && typeof b.project !== 'string') return 'project must be a string or null';
    out.project = typeof b.project === 'string' ? b.project.trim() : null;
  }
  if (!Object.keys(out).length) return 'nothing to change (text, tags or project)';
  return out;
}

/** Applies a patch. Secrets are filtered before anything is stored. */
export function applyLessonPatch(l: Lesson, patch: LessonPatch, now = new Date().toISOString()): Lesson {
  const next: Lesson = { ...l, updatedAt: now };
  if (patch.text !== undefined) next.text = patch.text;
  if (patch.tags !== undefined) next.tags = patch.tags;
  if (patch.project !== undefined) {
    if (patch.project) next.project = patch.project;
    else delete next.project;
  }
  return redactDeep(next);
}

const lessonSession = (l: Lesson) => ({ id: l.source.sessionId ?? 'agentcity', ...(l.project ? { project: l.project } : {}) });

/** PATCH /lessons/:id and DELETE /lessons/:id. Returns null when the route is not one of these. */
export function createLessonRoutes(deps: LessonRouteDeps) {
  return async (method: string, p: string, readBody: () => Promise<unknown>): Promise<LessonRouteResult | null> => {
    const m = p.match(/^\/lessons\/([^/]+)$/);
    if (!m || (method !== 'PATCH' && method !== 'DELETE')) return null;
    let id: string;
    try {
      id = decodeURIComponent(m[1] ?? '');
    } catch {
      return err(400, 'invalid id');
    }
    const l = deps.store.getLesson(id);
    if (!l) return err(404, 'lesson not found');
    if (method === 'PATCH') {
      const patch = parseLessonPatch(await readBody());
      if (typeof patch === 'string') return err(400, patch);
      const next = applyLessonPatch(l, patch);
      deps.store.updateLesson(next);
      deps.emit(createEvent({
        source: { tool: 'agentcity' }, session: lessonSession(next), agent: { id: 'agentcity' }, kind: 'lesson.write',
        lesson: { id: next.id, text: next.text, evidence: next.evidence, score: next.score, edited: true },
      }));
      return { status: 200, data: next };
    }
    deps.store.deleteLesson(id);
    deps.emit(createEvent({
      source: { tool: 'agentcity' }, session: lessonSession(l), agent: { id: 'agentcity' }, kind: 'metric',
      step: { action: 'lesson.deleted', category: 'other', target: l.id }, lessonId: l.id,
    }));
    return { status: 200, data: { ok: true } };
  };
}
