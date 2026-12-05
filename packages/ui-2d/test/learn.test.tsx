import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act, waitFor, within } from '@testing-library/react';
import { createAgentCityStore, demoEvents, demoLessons, summarizeSession, type EngineClient } from '@agent-city/ui-core';
import { AgentCityProvider, ControlRoom, MemoryPanel, ReplayView, drawSessionCard, type Ctx2D } from '../src/index.js';

afterEach(cleanup);

function setup() {
  const store = createAgentCityStore({ lang: 'en' });
  let lessons = demoLessons();
  const client = {
    url: 'test', close: vi.fn(), loadSession: vi.fn(async () => {}), decideApproval: vi.fn(async () => {}), sendControl: vi.fn(async () => {}),
    listSessions: vi.fn(async () => Object.values(store.getState().sessions)),
    listLessons: vi.fn(async () => lessons),
    addLesson: vi.fn(async (i) => ({ ...lessons[0]!, id: 'new', text: i.text, evidence: i.evidence })),
    lessonFeedback: vi.fn(async (id: string, helped: boolean) => {
      lessons = lessons.map((l) => (l.id === id ? { ...l, score: l.score + (helped ? 1 : -1), uses: l.uses + 1 } : l));
      return lessons.find((l) => l.id === id)!;
    }),
  } satisfies EngineClient;
  for (const e of demoEvents()) store.getState().dispatch({ type: 'event', event: e });
  return { store, client };
}

describe('<MemoryPanel />', () => {
  it('lists lessons with source/evidence/score, sends feedback and gates the form on verification', async () => {
    const { store, client } = setup();
    render(<AgentCityProvider store={store} client={client}><MemoryPanel /></AgentCityProvider>);
    await waitFor(() => expect(screen.getByTestId('lesson-l1')).toBeTruthy());
    const l1 = screen.getByTestId('lesson-l1');
    expect(l1.textContent).toContain('pnpm test -- cart: 42 passed');
    expect(l1.textContent).toContain('claude-code');
    expect(screen.getByText('Lessons')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Helped me: “Use integer cents for money”' }));
    await waitFor(() => expect(client.lessonFeedback).toHaveBeenCalledWith('l1', true));
    await waitFor(() => expect(store.getState().lessons.find((l) => l.id === 'l1')?.score).toBe(5));

    const save = screen.getByRole('button', { name: 'Save lesson' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(screen.getByText(/Only test-verified lessons are stored: tick/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Lesson'), { target: { value: 'Prefer cents' } });
    fireEvent.change(screen.getByLabelText(/Evidence \(test/), { target: { value: 'pnpm test: ok' } });
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Verified by tests'));
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(client.addLesson).toHaveBeenCalledWith(expect.objectContaining({ verified: true, evidence: 'pnpm test: ok' })));

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'cents' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(client.listLessons).toHaveBeenLastCalledWith('cents', undefined));
  });
});

describe('<MemoryPanel /> edit and delete', () => {
  function withEdits() {
    const ctx = setup();
    const client = {
      ...ctx.client,
      updateLesson: vi.fn(async (id: string, p: { text?: string; tags?: string[] }) => ({ ...demoLessons().find((l) => l.id === id)!, ...p })),
      deleteLesson: vi.fn(async () => {}),
    } satisfies EngineClient;
    render(<AgentCityProvider store={ctx.store} client={client}><MemoryPanel /></AgentCityProvider>);
    return { ...ctx, client };
  }

  it('no longer says the engine cannot edit or delete', async () => {
    withEdits();
    await waitFor(() => expect(screen.getByTestId('lesson-l1')).toBeTruthy());
    expect(screen.queryByText(/does not support editing/)).toBeNull();
    expect(screen.getByText(/Evidence is not editable/)).toBeTruthy();
  });

  it('edits text and tags inline; evidence is shown read-only', async () => {
    const { client, store } = withEdits();
    await waitFor(() => expect(screen.getByTestId('lesson-l1')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit: “Use integer cents for money”' }));
    const form = within(screen.getByTestId('lesson-l1')).getByRole('form');
    expect(form.textContent).toContain('Evidence and verification cannot be changed.');
    fireEvent.change(within(form).getByLabelText('Lesson'), { target: { value: 'Always use integer cents' } });
    fireEvent.change(within(form).getByLabelText(/Tags/), { target: { value: 'money, js' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(client.updateLesson).toHaveBeenCalledWith('l1', { text: 'Always use integer cents', tags: ['money', 'js'] }));
    await waitFor(() => expect(store.getState().lessons.find((l) => l.id === 'l1')?.text).toBe('Always use integer cents'));
    expect(screen.getByTestId('lesson-l1').textContent).toContain('Lesson updated.');
  });

  it('cancel discards the edit', async () => {
    const { client } = withEdits();
    await waitFor(() => expect(screen.getByTestId('lesson-l1')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Edit: “Use integer cents for money”' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(client.updateLesson).not.toHaveBeenCalled();
    expect(within(screen.getByTestId('lesson-l1')).queryByRole('form')).toBeNull();
  });

  it('delete needs an explicit confirmation', async () => {
    const { client, store } = withEdits();
    await waitFor(() => expect(screen.getByTestId('lesson-l1')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Delete: “Use integer cents for money”' }));
    expect(client.deleteLesson).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog').textContent).toContain('cannot be undone');
    fireEvent.click(screen.getByRole('button', { name: 'No, keep it' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Delete: “Use integer cents for money”' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    await waitFor(() => expect(client.deleteLesson).toHaveBeenCalledWith('l1'));
    await waitFor(() => expect(screen.queryByTestId('lesson-l1')).toBeNull());
    expect(store.getState().lessons.some((l) => l.id === 'l1')).toBe(false);
  });

  it('shows the engine error when delete fails', async () => {
    const { client } = withEdits();
    client.deleteLesson.mockRejectedValueOnce(new Error('lesson not found'));
    await waitFor(() => expect(screen.getByTestId('lesson-l1')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Delete: “Use integer cents for money”' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    await waitFor(() => expect(screen.getByTestId('lesson-l1').textContent).toContain('Could not delete: lesson not found'));
  });
});

describe('<ReplayView />', () => {
  it('opens a session, plays, changes speed, scrubs and shows the session card', async () => {
    const { store, client } = setup();
    render(<ControlRoom store={store} client={client} content={<ReplayView stage={<div data-testid="stage" />} />} />);
    fireEvent.click(within(screen.getByRole('listbox')).getAllByRole('option')[0]!);
    await waitFor(() => expect(store.getState().cursor).toBe(0));
    expect(client.loadSession).toHaveBeenCalledWith('demo-session');
    expect(screen.getByTestId('stage')).toBeTruthy();
    act(() => { fireEvent.click(screen.getByRole('button', { name: /Play/ })); });
    expect(store.getState().playback.playing).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: '4x' }));
    expect(store.getState().playback.speed).toBe(4);
    fireEvent.click(screen.getByRole('button', { name: /Pause/ }));
    expect(store.getState().playback.playing).toBe(false);
    fireEvent.change(screen.getByRole('slider', { name: 'Replay position' }), { target: { value: '5' } });
    expect(store.getState().cursor).toBe(5);
    const card = screen.getByTestId('session-card');
    expect(card.textContent).toContain('1 allowed · 0 denied');
    expect(screen.getByTestId('card-md').textContent).toContain('Built with AgentCity: 1 lessons applied, 1 human approvals');
  });
});

describe('drawSessionCard', () => {
  it('draws on a 2D context without external services', () => {
    const texts: string[] = [];
    const ctx: Ctx2D = {
      fillStyle: '', strokeStyle: '', font: '', lineWidth: 1,
      fillRect: vi.fn(), strokeRect: vi.fn(), fillText: (s: string) => { texts.push(s); },
      measureText: (s: string) => ({ width: s.length * 8 }) as TextMetrics,
    };
    drawSessionCard(ctx, summarizeSession(demoEvents()), 'es');
    expect(texts.some((s) => s.includes('Construido con AgentCity'))).toBe(true);
    expect(texts).toContain('shop-api');
  });
});

describe('lesson secrets at render time', () => {
  it('redacts text, evidence and aria-labels in MemoryPanel and the card image', async () => {
    const { store, client } = setup();
    const raw = { ...demoLessons()[0]!, id: 'sx', text: 'use API_KEY=hunter2', evidence: 'curl sk-ant-api03-abcdefghijklmnop' };
    client.listLessons.mockImplementation(async () => [raw]);
    render(<AgentCityProvider store={store} client={client}><MemoryPanel /></AgentCityProvider>);
    await waitFor(() => expect(screen.getByTestId('lesson-sx')).toBeTruthy());
    const li = screen.getByTestId('lesson-sx');
    expect(li.innerHTML).not.toMatch(/hunter2|abcdefghijklmnop/);
    const texts: string[] = [];
    const ctx: Ctx2D = {
      fillStyle: '', strokeStyle: '', font: '', lineWidth: 1,
      fillRect: vi.fn(), strokeRect: vi.fn(), fillText: (s: string) => { texts.push(s); },
      measureText: () => ({ width: 1 }) as TextMetrics,
    };
    const card = { ...summarizeSession(demoEvents()), lessonsWritten: [{ id: 'sx', text: raw.text }] };
    drawSessionCard(ctx, card, 'en');
    expect(texts.join(' ')).not.toMatch(/hunter2/);
  });
});
