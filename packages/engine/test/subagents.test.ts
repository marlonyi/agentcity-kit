import { describe, expect, it } from 'vitest';
import { createEvent } from '@agent-city/spec';
import { createSubagentCorrelator } from '../src/subagents.js';

describe('SubagentCorrelator (universal across all tools)', () => {
  it('folds child sessions spawned via delegation into the parent session with parentId and role', () => {
    const corr = createSubagentCorrelator(30_000);
    const known = new Set<string>(['parent-1']);
    const t0 = 1_000_000;

    // Parent invokes a subagent (Antigravity / Claude / Cursor / Codex / Gemini)
    const spawnCall = createEvent({
      source: { tool: 'antigravity' },
      session: { id: 'parent-1', cwd: 'C:\\repo\\agentcity-kit', project: 'agentcity-kit' },
      agent: { id: 'main', model: 'gemini-4-neon' },
      kind: 'step.start',
      step: { action: 'Task', category: 'communicate', target: 'Pueblo & Map2D Auditor' },
    });
    expect(corr.correlate(spawnCall, known, t0).session.id).toBe('parent-1');

    // Child arrives with its own conversationId 2s later
    const childStart = createEvent({
      source: { tool: 'antigravity' },
      session: { id: 'child-abc', cwd: 'C:\\repo\\agentcity-kit', project: 'agentcity-kit' },
      agent: { id: 'main', model: 'gemini-3.5-flash-lite' },
      kind: 'session.start',
    });
    const mappedStart = corr.correlate(childStart, known, t0 + 2000);
    expect(mappedStart.session.id).toBe('parent-1');
    expect(mappedStart.kind).toBe('agent.spawn');
    expect(mappedStart.agent.id).toBe('pueblo-map2d-auditor');
    expect(mappedStart.agent.parentId).toBe('main');
    expect(mappedStart.agent.role).toBe('Pueblo & Map2D Auditor');
    expect(mappedStart.agent.model).toBe('gemini-3.5-flash-lite');

    // Subsequent tool step from child stays bound to parent + subagent id
    const childStep = createEvent({
      source: { tool: 'antigravity' },
      session: { id: 'child-abc', cwd: 'C:\\repo\\agentcity-kit', project: 'agentcity-kit' },
      agent: { id: 'main', model: 'gemini-3.5-flash-lite' },
      kind: 'step.start',
      step: { action: 'Read', category: 'read', target: 'CityView.tsx' },
    });
    const mappedStep = corr.correlate(childStep, known, t0 + 4000);
    expect(mappedStep.session.id).toBe('parent-1');
    expect(mappedStep.agent.id).toBe('pueblo-map2d-auditor');
    expect(mappedStep.agent.parentId).toBe('main');

    // Child session.end becomes agent.end so it never closes the parent session
    const childEnd = createEvent({
      source: { tool: 'antigravity' },
      session: { id: 'child-abc', cwd: 'C:\\repo\\agentcity-kit', project: 'agentcity-kit' },
      agent: { id: 'main', model: 'gemini-3.5-flash-lite' },
      kind: 'session.end',
    });
    const mappedEnd = corr.correlate(childEnd, known, t0 + 6000);
    expect(mappedEnd.session.id).toBe('parent-1');
    expect(mappedEnd.kind).toBe('agent.end');
    expect(mappedEnd.agent.id).toBe('pueblo-map2d-auditor');
  });

  it('handles parallel subagents with identical roles by disambiguating agent ids', () => {
    const corr = createSubagentCorrelator(30_000);
    const known = new Set<string>(['p1']);
    const t0 = 2_000_000;

    for (let i = 0; i < 2; i++) {
      corr.correlate(
        createEvent({
          source: { tool: 'cursor' },
          session: { id: 'p1', project: 'app' },
          agent: { id: 'main' },
          kind: 'step.start',
          step: { action: 'subagent', category: 'communicate', target: 'Code Researcher' },
        }),
        known,
        t0 + i * 100,
      );
    }

    const c1 = corr.correlate(
      createEvent({ source: { tool: 'cursor' }, session: { id: 'c1', project: 'app' }, agent: { id: 'main' }, kind: 'session.start' }),
      known,
      t0 + 500,
    );
    const c2 = corr.correlate(
      createEvent({ source: { tool: 'cursor' }, session: { id: 'c2', project: 'app' }, agent: { id: 'main' }, kind: 'session.start' }),
      known,
      t0 + 600,
    );

    expect(c1.session.id).toBe('p1');
    expect(c2.session.id).toBe('p1');
    expect(c1.agent.id).toBe('code-researcher');
    expect(c2.agent.id).toBe('code-researcher-2');
  });

  it('never merges unrelated sessions when no delegation happened or window expired', () => {
    const corr = createSubagentCorrelator(5_000);
    const known = new Set<string>(['p1']);
    const t0 = 3_000_000;

    // Independent session with no prior delegation
    const indep = corr.correlate(
      createEvent({ source: { tool: 'codex' }, session: { id: 'other-1', project: 'app' }, agent: { id: 'main' }, kind: 'session.start' }),
      known,
      t0,
    );
    expect(indep.session.id).toBe('other-1');
    expect(indep.kind).toBe('session.start');

    // Delegation slot that expires before next session arrives
    corr.correlate(
      createEvent({
        source: { tool: 'codex' },
        session: { id: 'p1', project: 'app' },
        agent: { id: 'main' },
        kind: 'step.start',
        step: { action: 'spawn_agent', category: 'communicate', target: 'Worker' },
      }),
      known,
      t0,
    );
    const late = corr.correlate(
      createEvent({ source: { tool: 'codex' }, session: { id: 'other-2', project: 'app' }, agent: { id: 'main' }, kind: 'session.start' }),
      known,
      t0 + 10_000,
    );
    expect(late.session.id).toBe('other-2');
  });

  it('auto-fills parentId="main" for native in-session subagents missing parentId', () => {
    const corr = createSubagentCorrelator();
    const known = new Set<string>(['claude-1']);
    const ev = createEvent({
      source: { tool: 'claude-code' },
      session: { id: 'claude-1', project: 'app' },
      agent: { id: 'a56cb5e7', role: 'Explore', model: 'claude-haiku-5-5' },
      kind: 'step.start',
      step: { action: 'Read', category: 'read', target: 'index.ts' },
    });
    const out = corr.correlate(ev, known);
    expect(out.session.id).toBe('claude-1');
    expect(out.agent.parentId).toBe('main');
  });
});
