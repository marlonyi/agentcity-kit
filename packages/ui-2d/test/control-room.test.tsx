import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { createAgentCityStore, demoEvents, type EngineClient } from '@agent-city/ui-core';
import type { AgentEvent } from '@agent-city/spec';
import { ControlRoom } from '../src/index.js';

afterEach(cleanup);

function setup(lang: 'es' | 'en' = 'en') {
  const store = createAgentCityStore({ lang });
  const client: EngineClient = {
    url: 'test', close: vi.fn(), loadSession: vi.fn(async () => {}),
    decideApproval: vi.fn(async () => {}), sendControl: vi.fn(async () => {}),
  };
  store.getState().setConnection({ status: 'open' });
  for (const e of demoEvents().filter((x) => x.kind !== 'session.end')) store.getState().dispatch({ type: 'event', event: e });
  return { store, client };
}

describe('<ControlRoom />', () => {
  it('renders sessions, agents, timeline and plan', () => {
    const { store, client } = setup();
    render(<ControlRoom store={store} client={client} />);
    expect(screen.getByRole('status').textContent).toContain('Connected');
    expect(screen.getByText('shop-api')).toBeTruthy();
    expect(screen.getByTestId('agent-coder-1')).toBeTruthy();
    expect(screen.getByRole('tree')).toBeTruthy();
    expect(screen.getAllByText('Grep').length).toBeGreaterThan(0);
    // unknown category renders with the generic icon, without crashing
    expect(screen.getAllByText('Teleport').length).toBeGreaterThan(0);
  });

  it('approval gate: buttons and A/D shortcuts', () => {
    const { store, client } = setup();
    const ev = { ...demoEvents()[0]!, id: 'x', kind: 'approval.request', agent: { id: 'coder-1' },
      step: { action: 'Bash', category: 'execute', target: 'rm -rf /' }, approval: { requestId: 'r1', reason: 'dangerous' } } as AgentEvent;
    act(() => store.getState().dispatch({ type: 'approval.pending', approval: { requestId: 'r1', event: ev, createdAt: ev.ts, policyId: 'p1' } }));
    render(<ControlRoom store={store} client={client} />);
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.getByText('rm -rf /')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(client.decideApproval).toHaveBeenCalledWith('r1', { decision: 'allow', by: 'ui' });
    fireEvent.keyDown(window, { key: 'd' });
    expect(client.decideApproval).toHaveBeenCalledWith('r1', { decision: 'deny', by: 'ui' });
  });

  it('pause, prune, replay and language switch', () => {
    const { store, client } = setup('es');
    render(<ControlRoom store={store} client={client} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }));
    expect(client.sendControl).toHaveBeenCalledWith('demo-session', { type: 'pause' });
    const prune = screen.getAllByRole('button', { name: /Podar/ })[0]!;
    fireEvent.click(prune);
    expect(client.sendControl).toHaveBeenCalledWith('demo-session', expect.objectContaining({ type: 'prune' }));
    fireEvent.change(screen.getByRole('slider'), { target: { value: '2' } });
    expect(store.getState().cursor).toBe(2);
    expect(screen.getByText('Evento 3 de', { exact: false })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Idioma'), { target: { value: 'en' } });
    expect(screen.getByRole('button', { name: 'Back to live' })).toBeTruthy();
  });
});
