import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createEvent, type AgentEvent, type Lesson } from '@agent-city/spec';
import { createStore } from '../src/store.js';
import { ARCHIVED, FAILS_TO_PENALISE, createLearner, safeTranscriptPath, transcriptTokens } from '../src/learning.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ac-learn-'));

function setup() {
  const home = tmp();
  const store = createStore(home, { forceMemory: true });
  const emitted: AgentEvent[] = [];
  let t = Date.parse('2026-12-04T12:00:00Z');
  const learner = createLearner({ home, store, now: () => t, emit: (ev) => { emitted.push(ev); store.addEvent(ev); learner.onEvent(ev); } });
  const feed = (ev: AgentEvent) => { store.addEvent(ev); learner.onEvent(ev); };
  const advance = (ms: number) => { t += ms; };
  return { home, store, learner, feed, emitted, advance };
}

const lesson = (id: string, text: string, over: Partial<Lesson> = {}): Lesson => ({
  id, text, tags: [], score: 1, uses: 0, evidence: 'pnpm test ok', verified: true, source: { tool: 't' },
  createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', project: 'shop', ...over,
});
const ev = (kind: string, extra: Record<string, unknown> = {}, session = 's1'): AgentEvent =>
  createEvent({ source: { tool: 'claude-code' }, session: { id: session, project: 'shop' }, agent: { id: 'main' }, kind, ...extra } as never);
const test = (status: 'ok' | 'error', session = 's1') => ev('step.end', { step: { action: 'Bash', category: 'execute', target: 'pnpm test', status } }, session);
const edit = (file: string) => ev('step.end', { step: { action: 'Edit', category: 'write', target: file, status: 'ok' } });
const recall = (id: string) => ev('lesson.recall', { lesson: { id, text: 'x' } }, 'mcp-1');

describe('1. scoring from results', () => {
  it('a recalled lesson goes up when the next test run of the project passes', () => {
    const { store, learner, feed } = setup();
    store.addLesson(lesson('L1', 'Redondear precios con Math.round'));
    feed(recall('L1'));
    feed(test('ok'));
    expect(store.getLesson('L1')).toMatchObject({ score: 2, uses: 1 });
    feed(test('ok')); // no pending recall: nothing changes
    expect(store.getLesson('L1')!.score).toBe(2);
    void learner;
  });

  it('goes down after repeated failures without a pass', () => {
    const { store, feed } = setup();
    store.addLesson(lesson('L1', 'x', { score: 2 }));
    feed(recall('L1'));
    for (let i = 0; i < FAILS_TO_PENALISE; i++) feed(test('error'));
    expect(store.getLesson('L1')).toMatchObject({ score: 1, uses: 1 });
  });
});

describe('2. proposals & autonomous learning from fail -> edit -> pass', () => {
  it('auto-promotes a verified #auto lesson by default (autoLearn: true)', () => {
    const { store, learner, feed } = setup();
    expect(learner.getConfig().autoLearn).toBe(true);
    feed(test('error'));
    feed(edit('src/cart.ts'));
    feed(test('ok'));
    const saved = store.searchLessons(undefined, 'shop');
    expect(saved).toHaveLength(1);
    expect(saved[0]!.tags).toContain('auto');
    expect(saved[0]!.verified).toBe(true);
    expect(saved[0]!.text).toContain('cart.ts');
  });

  it('proposes a lesson when autoLearn is turned off; a person accepts or discards it', () => {
    const { learner, feed } = setup();
    learner.setConfig({ autoLearn: false });
    feed(test('error'));
    feed(edit('src/cart.ts'));
    feed(test('ok'));
    const [p] = learner.proposals();
    expect(p).toMatchObject({ command: 'pnpm test', files: ['src/cart.ts'], project: 'shop' });
    expect(p!.text).toContain('cart.ts');
    // same pattern again is not proposed twice
    feed(test('error')); feed(edit('src/cart.ts')); feed(test('ok'));
    expect(learner.proposals()).toHaveLength(1);
    expect(learner.takeProposal(p!.id)?.id).toBe(p!.id);
    expect(learner.proposals()).toHaveLength(0);
  });

  it('a pass without edits after a failure (flaky test) proposes nothing', () => {
    const { learner, feed } = setup();
    feed(test('error')); feed(test('ok'));
    expect(learner.proposals()).toHaveLength(0);
  });
});

describe('3. brief at session start', () => {
  it('gives the best active lessons of the project in few lines and records the recalls', () => {
    const { store, learner, emitted, feed } = setup();
    store.addLesson(lesson('A', 'Lección buena', { score: 5 }));
    store.addLesson(lesson('B', 'Lección archivada', { score: 9, tags: [ARCHIVED] }));
    store.addLesson(lesson('C', 'Lección sin valor', { score: 0 }));
    store.addLesson(lesson('D', 'De otro proyecto', { score: 9, project: 'other' }));
    const b = learner.brief('shop', 'sess-9', 'claude-code');
    expect(b.ids).toEqual(['A']);
    expect(b.text).toContain('- Lección buena');
    expect(emitted.map((e) => e.kind)).toEqual(['lesson.recall']);
    feed(test('ok')); // the brief counts as a recall: the lesson is scored
    expect(store.getLesson('A')!.score).toBe(6);
    expect(learner.brief('empty', 's').text).toBe('');
  });
});

describe('4. maintenance', () => {
  it('archives duplicates (keeping the best), lessons that keep failing and stale unused ones', () => {
    const { store, learner, advance } = setup();
    store.addLesson(lesson('A', 'Usar pnpm --filter para los scripts del paquete', { score: 3, uses: 2 }));
    store.addLesson(lesson('B', 'usar PNPM --filter para scripts del paquete', { score: 1, uses: 1 }));
    store.addLesson(lesson('C', 'Algo que nunca ayuda', { score: 0, uses: 4 }));
    store.addLesson(lesson('D', 'Vieja y sin usar', { score: 1, uses: 0 }));
    advance(100 * 24 * 60 * 60 * 1000);
    expect(learner.maintain()).toEqual({ merged: 1, archived: 2 });
    expect(store.getLesson('A')).toMatchObject({ uses: 3 });
    expect(store.getLesson('A')!.tags).not.toContain(ARCHIVED);
    for (const id of ['B', 'C', 'D']) expect(store.getLesson(id)!.tags).toContain(ARCHIVED);
    expect(store.getLesson('B')).toBeDefined(); // archived, never deleted
  });
});

describe('5. impact', () => {
  it('reads token usage only from transcripts inside ~/.claude', () => {
    const home = tmp();
    expect(safeTranscriptPath(path.join(home, '.claude', 'projects', 'x.jsonl'), home)).toBeTruthy();
    expect(safeTranscriptPath(path.join(home, 'secrets.jsonl'), home)).toBeUndefined();
    expect(safeTranscriptPath('/etc/passwd', home)).toBeUndefined();
    const t = [
      JSON.stringify({ message: { usage: { input_tokens: 100, output_tokens: 50, cache_creation_input_tokens: 10, cache_read_input_tokens: 999 } } }),
      'not json "usage"',
      JSON.stringify({ message: { usage: { input_tokens: 40, output_tokens: 0 } } }),
    ].join('\n');
    expect(transcriptTokens(t)).toBe(200);
  });

  it('compares sessions that used memory with those that did not, and says when there is not enough data', () => {
    const { learner, feed, store } = setup();
    const userHome = tmp();
    const dir = path.join(userHome, '.claude', 'projects');
    fs.mkdirSync(dir, { recursive: true });
    const learner2 = createLearner({ home: tmp(), store, userHome });
    for (let i = 0; i < 6; i++) {
      for (const used of [true, false]) {
        const sid = `${used ? 'm' : 'n'}${i}`;
        const tp = path.join(dir, `${sid}.jsonl`);
        fs.writeFileSync(tp, JSON.stringify({ message: { usage: { input_tokens: used ? 600 : 1000, output_tokens: 0 } } }));
        if (used) feed(ev('lesson.recall', { lesson: { id: 'x', text: 'x' } }, sid));
        feed(ev('step.start', { step: { action: 'Read', category: 'read' } }, sid));
        feed(test(used ? 'ok' : 'error', sid));
        feed({ ...ev('metric', {}, sid), transcriptPath: tp } as AgentEvent);
        // sessions need a summary to be listed
        store.upsertSession({ id: sid, tool: 'claude-code', startedAt: '2026-12-04T00:00:00Z', lastEventAt: `2026-12-04T00:00:0${i}Z`, eventCount: 3, agents: ['main'] });
      }
    }
    const r = learner2.impact();
    expect(r.enough).toBe(true);
    expect(r.withMemory).toMatchObject({ sessions: 6, avgTokens: 600, avgFailedTests: 0 });
    expect(r.withoutMemory).toMatchObject({ sessions: 6, avgTokens: 1000, avgFailedTests: 1 });
    expect(r.tokenSavingPct).toBe(40);
    void learner;
    const few = createLearner({ home: tmp(), store: createStore(tmp(), { forceMemory: true }) }).impact();
    expect(few.enough).toBe(false);
    expect(few.tokenSavingPct).toBeUndefined();
  });
});
