import { describe, it, expect } from 'vitest';
import { createEvent, type AgentEvent } from '@agent-city/spec';
import { createAgentCityStore } from '../src/index.js';

const ev = (session: string, ts: string): AgentEvent =>
  createEvent({ source: { tool: 'claude-code' }, session: { id: session }, agent: { id: 'main' }, kind: 'step.start', ts,
    step: { action: 'Write', category: 'write', target: 'README.md' } });

describe('follow live session', () => {
  it('switches to a new session that starts acting while the page is open', () => {
    const store = createAgentCityStore();
    store.getState().dispatch({ type: 'event', event: ev('old', '2026-11-27T10:00:00Z') });
    expect(store.getState().selectedSessionId).toBe('old');
    store.getState().dispatch({ type: 'event', event: ev('new', '2026-11-27T10:05:00Z') });
    expect(store.getState().selectedSessionId).toBe('new');
  });

  it('stays on a session the user picked, until they follow live again', () => {
    const store = createAgentCityStore();
    store.getState().dispatch({ type: 'event', event: ev('a', '2026-11-27T10:00:00Z') });
    store.getState().dispatch({ type: 'event', event: ev('b', '2026-11-27T10:01:00Z') });
    store.getState().selectSession('a');
    store.getState().dispatch({ type: 'event', event: ev('b', '2026-11-27T10:02:00Z') });
    expect(store.getState().selectedSessionId).toBe('a');
    expect(store.getState().followLive).toBe(false);
    store.getState().followLiveSessions();
    expect(store.getState().followLive).toBe(true);
    expect(store.getState().selectedSessionId).toBe('b');
  });

  it('does not jump away while replaying', () => {
    const store = createAgentCityStore();
    store.getState().dispatch({ type: 'event', event: ev('a', '2026-11-27T10:00:00Z') });
    store.getState().setCursor(0);
    store.getState().dispatch({ type: 'event', event: ev('b', '2026-11-27T10:01:00Z') });
    expect(store.getState().selectedSessionId).toBe('a');
  });
});
