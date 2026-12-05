import { describe, expect, it } from 'vitest';
import { createEvent } from '@agent-city/spec';
import { agentDisplayId, createAgentCityStore, selectAllCityAgents, sessionLabel } from '../src/index.js';

describe('team city in the UI state', () => {
  it('sessionLabel prefixes the teammate handle', () => {
    expect(sessionLabel({ id: 's1', project: 'shop-api' })).toBe('shop-api');
    expect(sessionLabel({ id: 's1' })).toBe('s1');
    expect(sessionLabel({ id: 'peer:ana:s1', project: 'shop-api', peer: 'ana' })).toBe('ana · shop-api');
    expect(sessionLabel({ id: 'peer:ana:s1', peer: 'ana' })).toBe('ana · s1');
    expect(sessionLabel({ id: 'peer:srv:ana:s1', peer: 'ana' })).toBe('ana · s1');
  });

  it('agentDisplayId hides the internal teammate prefix', () => {
    expect(agentDisplayId('main')).toBe('main');
    expect(agentDisplayId('peer:ana:main')).toBe('main');
    expect(agentDisplayId('peer:srv:ana:sub:1')).toBe('sub:1');
  });

  it("keeps the teammate handle on sessions built from a peer's events", () => {
    const store = createAgentCityStore({ lang: 'en' });
    store.getState().dispatch({
      type: 'event',
      event: createEvent({ source: { tool: 'cursor' }, session: { id: 'peer:ana:s1', project: 'web' }, agent: { id: 'main' }, kind: 'step.start', peer: { handle: 'ana' } }),
    });
    expect(store.getState().sessions['peer:ana:s1']).toMatchObject({ peer: 'ana', project: 'web' });
    expect(selectAllCityAgents(store.getState())).toEqual([expect.objectContaining({ id: 'main', peer: 'ana' })]);
  });
});
