import { describe, expect, it } from 'vitest';
import { createEvent, type AgentEvent } from '@agentcity/spec';
import { agentsFromEvents } from '../src/index.js';

const ev = (over: Partial<AgentEvent>): AgentEvent =>
  createEvent({ source: { tool: 'claude-code' }, session: { id: 's1' }, agent: { id: 'main' }, kind: 'step.start', step: { action: 'Edit', category: 'write' }, ...over });

describe('team city agents', () => {
  it("keeps a teammate's 'main' apart from the local 'main' and tags it", () => {
    const agents = agentsFromEvents([
      ev({}),
      // the engine scopes teammates' ids at the source (team.ts fromPeerEvent)
      ev({ session: { id: 'peer:ana:s1' }, agent: { id: 'peer:ana:main' }, peer: { handle: 'ana' } }),
      ev({ session: { id: 'peer:ana:s1' }, agent: { id: 'peer:ana:sub', parentId: 'peer:ana:main' }, peer: { handle: 'ana' } }),
    ]);
    expect(agents.map((a) => a.id).sort()).toEqual(['main', 'peer:ana:main', 'peer:ana:sub']);
    expect(agents.find((a) => a.id === 'peer:ana:main')).toMatchObject({ peer: 'ana', sessionId: 'peer:ana:s1' });
    expect(agents.find((a) => a.id === 'peer:ana:sub')!.parentId).toBe('peer:ana:main');
    expect(agents.find((a) => a.id === 'main')!.peer).toBeUndefined();
  });
});
