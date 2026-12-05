import { describe, expect, it } from 'vitest';
import { createEvent, type AgentEvent, type Lesson } from '@agent-city/spec';
import { isTestCommand, verifyFromEvents } from '../src/verify.js';
import { rankLessons, terms } from '../src/search.js';

const NOW = Date.parse('2026-12-04T12:00:00Z');
const run = (target: string, status: 'ok' | 'error', minutesAgo: number, over: { session?: string; project?: string } = {}): AgentEvent => ({
  ...createEvent({
    source: { tool: 'claude-code' }, session: { id: over.session ?? 'hook-1', ...(over.project ? { project: over.project } : {}) },
    agent: { id: 'main' }, kind: 'step.end', step: { action: 'Bash', category: 'execute', target, status },
  }),
  ts: new Date(NOW - minutesAgo * 60_000).toISOString(),
});

describe('lesson verification', () => {
  it('recognises test commands of many stacks', () => {
    for (const c of ['pnpm test', 'npm run test -- cart', 'npx vitest run', 'pytest -q', 'python -m unittest', 'cargo test', 'go test ./...', './gradlew test', 'flutter test']) {
      expect(isTestCommand(c)).toBe(true);
    }
    expect(isTestCommand('cd api && FOO=1 pnpm test')).toBe(true);
    for (const c of ['ls', 'git status', 'echo pnpm test', 'pnpm build', 'grep -rn pytest .', 'cat package.json | grep vitest', 'pnpm test || true', 'pytest; exit 0']) {
      expect(isTestCommand(c)).toBe(false);
    }
  });

  it('needs a recent passing run of the same project', () => {
    expect(verifyFromEvents([], { project: 'shop' }, NOW)).toEqual({ ok: false, reason: 'no-test-run' });
    expect(verifyFromEvents([run('pnpm test', 'ok', 90, { project: 'shop' })], { project: 'shop' }, NOW).ok).toBe(false);
    expect(verifyFromEvents([run('pnpm test', 'ok', 5, { project: 'other' })], { project: 'shop' }, NOW).ok).toBe(false);
    const v = verifyFromEvents([run('pnpm test', 'ok', 5, { project: 'shop' })], { sessionId: 'mcp-xyz', project: 'shop' }, NOW);
    expect(v).toMatchObject({ ok: true, proof: { command: 'pnpm test', sessionId: 'hook-1' } });
  });

  it('never accepts a step the model reports about itself through MCP', () => {
    const fake = { ...run('pnpm test', 'ok', 1, { project: 'shop' }), source: { tool: 'claude-code', channel: 'mcp' } } as AgentEvent;
    const testStep = { ...fake, step: { action: 'x', category: 'test', status: 'ok' } } as AgentEvent;
    expect(verifyFromEvents([fake, testStep], { project: 'shop' }, NOW).ok).toBe(false);
    expect(verifyFromEvents([run('pnpm test', 'ok', 1)], {}, NOW).ok).toBe(false); // no project, no session: no proof
  });

  it('refuses when the latest run failed', () => {
    const evs = [run('pnpm test', 'ok', 20, { project: 'shop' }), run('pnpm test', 'error', 2, { project: 'shop' })];
    expect(verifyFromEvents(evs, { project: 'shop' }, NOW)).toEqual({ ok: false, reason: 'last-test-failed' });
  });
});

const lesson = (text: string, tags: string[] = [], score = 1): Lesson => ({
  id: text, text, tags, score, uses: 0, evidence: 'x', verified: true, source: { tool: 't' }, createdAt: '', updatedAt: '',
});

describe('lesson search', () => {
  it('matches words, accents and roots instead of the exact phrase', () => {
    expect(terms('Arreglar el redondeo de los PRECIOS')).toEqual(['redon', 'preci']);
    const list = [lesson('Redondear precios con Math.round(x*100)/100'), lesson('Usar pnpm --filter'), lesson('El precio se cachea', [], 5)];
    const r = rankLessons(list, 'arreglar redondeo de precios');
    expect(r.map((l) => l.id)).toEqual([list[0]!.id, list[2]!.id]);
  });

  it('tags weigh more and no query orders by score', () => {
    const list = [lesson('migraciones de base de datos'), lesson('otra cosa', ['database'], 0)];
    expect(rankLessons(list, 'database')[0]!.id).toBe('otra cosa');
    expect(rankLessons(list).map((l) => l.score)).toEqual([1, 0]);
    const tests = [lesson('Run tests with --runInBand'), lesson('vitest needs jsdom')];
    expect(rankLessons(tests, 'test').map((l) => l.id)).toEqual([tests[0]!.id]);
    expect(rankLessons(tests, 'vite')).toHaveLength(1);
  });
});
