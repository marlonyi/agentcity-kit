import type { AgentEvent, PendingApproval, SessionSummary } from '@agent-city/spec';

export function ev(kind: string, extra: Partial<AgentEvent> = {}): AgentEvent {
  return {
    v: '0.1',
    id: `e-${Math.random()}`,
    ts: '2026-11-29T10:00:00.000Z',
    source: { tool: 'claude-code' },
    session: { id: 's1', cwd: '/repo' },
    agent: { id: 'main' },
    kind,
    ...extra,
  } as AgentEvent;
}

export const session: SessionSummary = {
  id: 's1', tool: 'claude-code', project: 'repo', cwd: '/repo', startedAt: '2026-11-29T10:00:00.000Z',
  lastEventAt: '2026-11-29T10:01:00.000Z', eventCount: 3, agents: ['main', 'sub-1'],
};

export const approval: PendingApproval = {
  requestId: 'r1',
  createdAt: '2026-11-29T10:01:00.000Z',
  event: ev('step.start', { step: { action: 'Bash', category: 'execute', target: 'rm -rf dist' } }),
};
