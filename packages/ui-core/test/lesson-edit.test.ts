import { describe, it, expect, vi } from 'vitest';
import type { Lesson } from '@agent-city/spec';
import {
  createAgentCityStore, deleteLesson, demoLessons, editDraftToPatch, editLesson, lessonToEditDraft, refreshLessons, runDemo,
  connectEngine, type EngineClient,
} from '../src/index.js';

const lesson: Lesson = {
  id: 'l1', text: 'Use cents', project: 'shop', tags: ['money'], source: { tool: 't' }, evidence: 'ok', verified: true,
  score: 1, uses: 0, createdAt: '', updatedAt: '',
};

describe('edit drafts', () => {
  it('round-trips and returns only changed fields', () => {
    const d = lessonToEditDraft(lesson);
    expect(d).toEqual({ text: 'Use cents', tags: 'money', project: 'shop' });
    expect(editDraftToPatch(lesson, d)).toBeNull();
    expect(editDraftToPatch(lesson, { ...d, text: ' Use integer cents ' })).toEqual({ text: 'Use integer cents' });
    expect(editDraftToPatch(lesson, { ...d, tags: 'money, db, db' })).toEqual({ tags: ['money', 'db'] });
    expect(editDraftToPatch(lesson, { ...d, project: '' })).toEqual({ project: null });
    expect(editDraftToPatch(lesson, { ...d, text: '  ' })).toBe('text');
  });
});

describe('editLesson / deleteLesson', () => {
  it('updates and removes lessons in the store via the client', async () => {
    const store = createAgentCityStore({ lang: 'en' });
    store.getState().setLessons([lesson], 'ready');
    const client = {
      url: 't', close: vi.fn(), loadSession: vi.fn(), decideApproval: vi.fn(), sendControl: vi.fn(),
      updateLesson: vi.fn(async (_id: string, p: { text?: string }) => ({ ...lesson, ...p, updatedAt: 'now' })),
      deleteLesson: vi.fn(async () => {}),
    } satisfies EngineClient;
    await editLesson('l1', { text: 'New' }, { store, client });
    expect(store.getState().lessons[0]).toMatchObject({ text: 'New', updatedAt: 'now' });
    await deleteLesson('l1', { store, client });
    expect(store.getState().lessons).toEqual([]);
    expect(client.deleteLesson).toHaveBeenCalledWith('l1');
  });

  it('throws when the client cannot edit', async () => {
    const store = createAgentCityStore({ lang: 'en' });
    const client = { url: 't', close: vi.fn(), loadSession: vi.fn(), decideApproval: vi.fn(), sendControl: vi.fn() } satisfies EngineClient;
    await expect(editLesson('l1', { text: 'x' }, { store, client })).rejects.toThrow('engine unavailable');
    await expect(deleteLesson('l1', { store, client })).rejects.toThrow('engine unavailable');
  });

  it('HTTP client sends PATCH and DELETE to /lessons/:id', async () => {
    const calls: [string, string | undefined, unknown][] = [];
    const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push([url, init?.method, init?.body]);
      return new Response(JSON.stringify(init?.method === 'DELETE' ? { ok: true } : lesson), { status: 200 });
    });
    const store = createAgentCityStore({ lang: 'en' });
    const c = connectEngine('http://127.0.0.1:1', { store, fetch: fetchFn as unknown as typeof fetch, WebSocket: () => ({ readyState: 0, send() {}, close() {}, onopen: null, onclose: null, onerror: null, onmessage: null }) });
    await c.updateLesson!('a b', { tags: ['x'] });
    await c.deleteLesson!('a b');
    c.close();
    expect(calls).toEqual([
      ['http://127.0.0.1:1/lessons/a%20b', 'PATCH', JSON.stringify({ tags: ['x'] })],
      ['http://127.0.0.1:1/lessons/a%20b', 'DELETE', undefined],
    ]);
  });

  it('demo mode simulates edit and delete (and keeps evidence)', async () => {
    const store = createAgentCityStore({ lang: 'en' });
    const c = runDemo({ store, speed: 1000 });
    try {
      const first = demoLessons()[0]!;
      const edited = await c.updateLesson!(first.id, { text: 'Edited in demo', tags: ['demo'] });
      expect(edited).toMatchObject({ id: first.id, text: 'Edited in demo', tags: ['demo'], evidence: first.evidence });
      await refreshLessons(undefined, undefined, { store, client: c });
      expect(store.getState().lessons.find((l) => l.id === first.id)?.text).toBe('Edited in demo');
      await deleteLesson(first.id, { store, client: c });
      await refreshLessons(undefined, undefined, { store, client: c });
      expect(store.getState().lessons.some((l) => l.id === first.id)).toBe(false);
      await expect(c.deleteLesson!(first.id)).rejects.toThrow('lesson not found');
    } finally {
      c.close();
    }
  });
});
