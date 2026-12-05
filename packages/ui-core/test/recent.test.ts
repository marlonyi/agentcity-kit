import { describe, expect, it } from 'vitest';
import { createEvent, type AgentEvent } from '@agent-city/spec';
import { deriveAgents, toCityAgent, RECENT_MAX } from '../src/index.js';

const ev = (kind: string, step?: Record<string, unknown>, agent: Record<string, unknown> = { id: 'main' }): AgentEvent =>
  createEvent({ source: { tool: 'claude-code' }, session: { id: 's' }, agent, kind, ...(step ? { step } : {}) } as never);

describe('recent steps (the agent terminal)', () => {
  it('pairs start and end, keeps failures and the model, and caps the list', () => {
    const evs = [
      ev('session.start', undefined, { id: 'main', model: 'claude-opus-4-1' }),
      ev('step.start', { action: 'Read', category: 'read', target: 'README.md' }),
      ev('step.end', { action: 'Read', category: 'read', target: 'README.md', status: 'ok' }),
      ev('step.start', { action: 'Bash', category: 'execute', target: 'pnpm test' }),
      ev('step.end', { action: 'Bash', category: 'execute', target: 'pnpm test', status: 'error' }),
      ev('step.start', { action: 'Edit', category: 'write', target: 'cart.ts' }),
    ];
    const [a] = deriveAgents(evs);
    expect(a!.recent).toEqual([
      { action: 'Read', target: 'README.md', status: 'ok' },
      { action: 'Bash', target: 'pnpm test', status: 'error' },
      { action: 'Edit', target: 'cart.ts', status: 'running' },
    ]);
    expect(toCityAgent(a!, 's', 'claude-code')).toMatchObject({ model: 'claude-opus-4-1', recent: a!.recent });
    const many = Array.from({ length: 20 }, (_, i) => ev('step.start', { action: `T${i}`, category: 'other' }));
    expect(deriveAgents(many)[0]!.recent).toHaveLength(RECENT_MAX);
  });
});
