import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within, act } from '@testing-library/react';
import { createAgentCityStore, demoCheckpoints, demoEvents, demoFiles, runDemo, type EngineClient } from '@agent-city/ui-core';
import {
  AgentCityProvider, Avatar, CityMap2D, ControlRoom, DiffObservatory, MapView, SettingsView, SessionCardPanel, Timeline,
} from '../src/index.js';

afterEach(() => { cleanup(); vi.useRealTimers(); });

function setup(extra: Partial<EngineClient> = {}, opts: { end?: boolean } = {}) {
  const store = createAgentCityStore({ lang: 'en' });
  const evs = demoEvents().filter((e) => opts.end || e.kind !== 'session.end');
  const client: EngineClient = {
    url: 'test', close: vi.fn(), loadSession: vi.fn(async () => {}), decideApproval: vi.fn(async () => {}), sendControl: vi.fn(async () => {}),
    listFiles: vi.fn(async () => demoFiles(evs)), listCheckpoints: vi.fn(async () => demoCheckpoints(evs)),
    ...extra,
  };
  for (const e of evs) store.getState().dispatch({ type: 'event', event: e });
  return { store, client, evs };
}

describe('narrative timeline', () => {
  it('shows sentences grouped by turn, expands technical detail and filters', async () => {
    const { store, client } = setup();
    render(<AgentCityProvider store={store} client={client}><Timeline /></AgentCityProvider>);
    expect(screen.getAllByText('coder-1', { exact: false }).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/edited/, { selector: 'p' }).length).toBe(2);
    const toggle = screen.getAllByRole('button', { name: /Technical details: coder-1 searched for roundPrice/ })[0]!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('step.start')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'error' } });
    expect(screen.getByText(/1 of/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'all' } });
    // checkpoints are marked on the write steps
    await waitFor(() => expect(screen.getAllByText('Checkpoint').length).toBe(2));
  });

  it('rewind asks to pause first, lists the files and confirms explicitly', async () => {
    const rewind = vi.fn(async () => ({ restored: ['src/cart.ts'], deleted: ['test/cart.test.ts'], skipped: [] }));
    const { store, client } = setup({ rewind });
    render(<AgentCityProvider store={store} client={client}><Timeline /></AgentCityProvider>);
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Rewind here/ }).length).toBe(2));
    fireEvent.click(screen.getAllByRole('button', { name: /^Rewind here/ })[0]!);
    const dlg = screen.getByRole('dialog');
    expect(dlg.textContent).toContain('must be paused');
    expect(within(dlg).getByText('test/cart.test.ts')).toBeTruthy();
    const confirm = within(dlg).getByRole('button', { name: 'Yes, rewind these files' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(within(dlg).getByRole('button', { name: /Pause the session/ }));
    expect(client.sendControl).toHaveBeenCalledWith('demo-session', { type: 'pause' });
    act(() => store.getState().dispatch({ type: 'session.update', session: { ...store.getState().sessions['demo-session']!, paused: true } }));
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(dlg.textContent).toContain('Rewound: 1 restored, 1 deleted, 0 skipped.'));
    expect(rewind).toHaveBeenCalledWith('demo-session', { checkpointId: expect.stringMatching(/^cp-/) });
  });

  it('fork shows the branch, or the not-a-git-repo message on 409', async () => {
    const { EngineError } = await import('@agent-city/ui-core');
    const fork = vi.fn().mockRejectedValueOnce(new EngineError('not a git repository', 409))
      .mockResolvedValueOnce({ branch: 'agentcity/try', worktree: '/tmp/wt' });
    const { store, client } = setup({ fork });
    render(<AgentCityProvider store={store} client={client}><Timeline /></AgentCityProvider>);
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Fork from here/ }).length).toBe(2));
    fireEvent.click(screen.getAllByRole('button', { name: /^Fork from here/ })[0]!);
    const dlg = screen.getByRole('dialog');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Create branch' }));
    await waitFor(() => expect(dlg.textContent).toContain('not a git repository'));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Create branch' }));
    await waitFor(() => expect(dlg.textContent).toContain('Branch agentcity/try created at /tmp/wt'));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('2D map', () => {
  it('draws stations and one avatar per agent with an accessible legend', () => {
    const { store, client, evs } = setup();
    const i = evs.findIndex((e) => e.step?.action === 'Teleport');
    act(() => store.getState().setCursor(i));
    render(<AgentCityProvider store={store} client={client}><CityMap2D /></AgentCityProvider>);
    expect(screen.getByTestId('map-agent-coder-1').getAttribute('aria-label')).toBe('coder-1 at Other: Teleport unknown tool');
    expect(screen.getByTestId('map-agent-director').getAttribute('aria-label')).toContain('Plaza');
    fireEvent.click(screen.getByTestId('map-agent-coder-1'));
    expect(store.getState().focusAgentId).toBe('coder-1');
    expect(screen.getByText('Who is where')).toBeTruthy();
  });

  it('city mode shows agents of every session', () => {
    const { store, client, evs } = setup();
    for (const e of evs) store.getState().dispatch({ type: 'event', event: { ...e, id: `o-${e.id}`, session: { id: 'other', project: 'billing' } } });
    store.getState().setViewMode('city');
    render(<AgentCityProvider store={store} client={client}><MapView /></AgentCityProvider>);
    expect(screen.getAllByText(/billing/).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /^coder-1 at/ }).length).toBe(2);
  });

  it('avatar never breaks on unknown roles or tools', () => {
    const { container } = render(<Avatar role="astronaut" tool="mystery" mood="working" category="quantum" />);
    expect(container.querySelector('svg')).toBeTruthy();
  });
});

describe('focus and city modes', () => {
  it('switches between focus (hero + intent map) and city (all sessions)', () => {
    const { store, client } = setup();
    render(<ControlRoom store={store} client={client} />);
    expect(screen.getByRole('heading', { name: /director/ })).toBeTruthy();
    expect(screen.getByRole('tree')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /City/ }));
    expect(store.getState().viewMode).toBe('city');
    expect(screen.getByTestId('ov-demo-session')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Open in focus/ }));
    expect(store.getState().viewMode).toBe('focus');
    fireEvent.click(screen.getByRole('button', { name: 'Follow coder-1' }));
    expect(screen.getByRole('heading', { name: /coder-1/ })).toBeTruthy();
  });
});

describe('diff observatory', () => {
  it('lists files, shows split and unified diffs and explains skipped content', async () => {
    const { store, client } = setup();
    render(<AgentCityProvider store={store} client={client}><DiffObservatory /></AgentCityProvider>);
    await waitFor(() => expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(5));
    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    fireEvent.click(options[0]!);
    expect(screen.getByRole('table', { name: 'Side by side' })).toBeTruthy();
    expect(screen.getAllByText(/toCents/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Unified' }));
    expect(screen.getByRole('table', { name: 'Unified' })).toBeTruthy();
    fireEvent.click(options[3]!);
    expect(screen.getByTestId('diff-skipped').textContent).toContain('never stores or shows');
    fireEvent.click(options[4]!);
    expect(screen.getByTestId('diff-skipped').textContent).toContain('Binary file');
  });

  it('says so when the engine cannot provide files', async () => {
    const { store, client } = setup({ listFiles: vi.fn(async () => { throw new Error('down'); }) });
    render(<AgentCityProvider store={store} client={client}><DiffObservatory /></AgentCityProvider>);
    await waitFor(() => expect(screen.getByText(/Could not load changes/)).toBeTruthy());
  });
});

describe('settings and sharing (demo client)', () => {
  it('integrations start off, explain what leaves the PC, need consent, then enable PR comments and OTel export', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const store = createAgentCityStore({ lang: 'en' });
    const client = runDemo({ store, speed: 1000 });
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    render(<AgentCityProvider store={store} client={client}><SettingsView /><SessionCardPanel /></AgentCityProvider>);
    await waitFor(() => expect(screen.getByTestId('integration-github')).toBeTruthy());
    for (const id of ['github', 'slack', 'otel']) expect(within(screen.getByTestId(`integration-${id}`)).getByText('Off')).toBeTruthy();
    expect(screen.getByTestId('integration-github').textContent).toContain('Never your code');
    expect(screen.queryByRole('form', { name: 'Comment on the PR' })).toBeNull();
    const gh = within(screen.getByTestId('integration-github'));
    fireEvent.change(gh.getByLabelText('Repository (owner/name)'), { target: { value: 'acme/shop' } });
    const enable = gh.getByRole('button', { name: 'Enable GitHub' }) as HTMLButtonElement;
    expect(enable.disabled).toBe(true);
    fireEvent.click(gh.getByLabelText('I understand which data will be sent'));
    fireEvent.click(enable);
    await waitFor(() => expect(gh.getByText('On')).toBeTruthy());
    const share = await screen.findByRole('form', { name: 'Comment on the PR' });
    fireEvent.change(within(share).getByLabelText('PR number'), { target: { value: '7' } });
    fireEvent.click(within(share).getByRole('button', { name: 'Post comment' }));
    await waitFor(() => expect(share.textContent).toContain('Comment posted.'));
    const exp = screen.getAllByRole('button', { name: 'Export session to OpenTelemetry' })[0] as HTMLButtonElement;
    expect(exp.disabled).toBe(true);
    const ot = within(screen.getByTestId('integration-otel'));
    fireEvent.change(ot.getByLabelText('OTLP/HTTP endpoint'), { target: { value: 'http://127.0.0.1:4318' } });
    fireEvent.click(ot.getByLabelText('I understand which data will be sent'));
    fireEvent.click(ot.getByRole('button', { name: 'Enable OpenTelemetry' }));
    await waitFor(() => expect(exp.disabled).toBe(false));
    fireEvent.click(exp);
    await waitFor(() => expect(screen.getByText(/Exported \d+ spans/)).toBeTruthy());
    client.close();
  });

  it('PR comment shows "not available" on 404', async () => {
    const { EngineError } = await import('@agent-city/ui-core');
    const { store, client } = setup({
      listIntegrations: vi.fn(async () => [{ id: 'github' as const, enabled: true, configured: true, target: 'a/b' }]),
      shareGithub: vi.fn(async () => { throw new EngineError('nope', 404); }),
    }, { end: true });
    render(<AgentCityProvider store={store} client={client}><SessionCardPanel /></AgentCityProvider>);
    const share = await screen.findByRole('form', { name: 'Comment on the PR' });
    fireEvent.change(within(share).getByLabelText('PR number'), { target: { value: '3' } });
    fireEvent.click(within(share).getByRole('button', { name: 'Post comment' }));
    await waitFor(() => expect(share.textContent).toContain('Not available'));
  });
});
