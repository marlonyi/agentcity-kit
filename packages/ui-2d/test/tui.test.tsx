// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup } from 'ink-testing-library';
import { createAgentCityStore, demoEvents, demoFiles, demoLessons, demoPastEvents, demoPastSummary, type EngineClient } from '@agent-city/ui-core';
import { TuiApp, parseTuiArgs, saveCardMarkdown, type TuiTab } from '../src/tui/index.js';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

afterEach(() => cleanup());
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

function setup(tab: TuiTab = 'control', readOnly = false) {
  const store = createAgentCityStore({ lang: 'en' });
  const evs = demoEvents();
  for (const e of evs) store.getState().dispatch({ type: 'event', event: e });
  store.getState().loadEvents('demo-yesterday', demoPastEvents());
  store.getState().mergeSessions([demoPastSummary()]);
  const sid = evs[0]!.session.id;
  store.getState().selectSession(sid);
  const client: EngineClient = {
    url: 'test', close: vi.fn(), loadSession: vi.fn(async () => {}), decideApproval: vi.fn(async () => {}), sendControl: vi.fn(async () => {}),
    listFiles: vi.fn(async () => demoFiles(evs)), listLessons: vi.fn(async () => demoLessons()),
    lessonFeedback: vi.fn(async (id: string) => demoLessons().find((l) => l.id === id)!), listSessions: vi.fn(async () => Object.values(store.getState().sessions)),
  };
  const saveMarkdown = vi.fn(async () => '/tmp/card.md');
  const r = render(<TuiApp store={store} client={client} initialTab={tab} readOnly={readOnly} saveMarkdown={saveMarkdown} />);
  return { store, client, sid, r, saveMarkdown };
}

describe('TUI', () => {
  it('renders the control tab with sessions, agents and timeline', () => {
    const { r } = setup();
    const f = r.lastFrame()!;
    expect(f).toContain('Sessions');
    expect(f).toContain('1 Control');
    expect(f).toContain('6 Help');
  });

  it('switches tabs with number keys', async () => {
    const { r } = setup();
    await tick();
    r.stdin.write('6'); await tick();
    expect(r.lastFrame()).toContain('1-6 tabs');
    r.stdin.write('2'); await tick();
    expect(r.lastFrame()).toContain('Intent map');
  });

  it('control: space pauses the session, f follows live', async () => {
    const { r, client, sid, store } = setup();
    await tick();
    r.stdin.write(' '); await tick();
    expect(client.sendControl).toHaveBeenCalledWith(sid, { type: 'pause' });
    expect(store.getState().followLive).toBe(false);
    r.stdin.write('f'); await tick();
    expect(store.getState().followLive).toBe(true);
  });

  it('plan: p prunes the selected node', async () => {
    const { r, client, sid } = setup('plan');
    await tick();
    r.stdin.write('p'); await tick();
    expect(client.sendControl).toHaveBeenCalledWith(sid, expect.objectContaining({ type: 'prune' }));
    expect(r.lastFrame()).toContain('Prune requested');
  });

  it('diff: lists files and shows a coloured unified diff', async () => {
    const { r } = setup('diff');
    await tick(60);
    const f = r.lastFrame()!;
    expect(f).toContain('Files touched');
    expect(f).toMatch(/\+ /);
    r.stdin.write('\u001B[B'); await tick();
    expect(r.lastFrame()).toBeTruthy();
  });

  it('memory: search with / and feedback with +', async () => {
    const { r, client } = setup('memory');
    await tick(60);
    expect(r.lastFrame()).toContain(demoLessons()[0]!.text.slice(0, 20));
    r.stdin.write('+'); await tick();
    expect(client.lessonFeedback).toHaveBeenCalledWith(demoLessons()[0]!.id, true);
    r.stdin.write('/'); await tick(150);
    r.stdin.write('x'); await tick(150);
    r.stdin.write('\r');
    await vi.waitFor(() => expect(client.listLessons).toHaveBeenLastCalledWith('x', undefined));
  });

  it('replay: play, speed, scrub and save Markdown', async () => {
    const { r, store, saveMarkdown } = setup('replay');
    await tick();
    expect(r.lastFrame()).toContain('Session card');
    r.stdin.write('s'); await tick();
    expect(store.getState().playback.speed).toBe(2);
    r.stdin.write('\u001B[D'); await tick();
    expect(store.getState().cursor).not.toBeNull();
    r.stdin.write(' '); await tick();
    expect(store.getState().playback.playing).toBe(true);
    r.stdin.write(' '); await tick();
    expect(store.getState().playback.playing).toBe(false);
    r.stdin.write('m'); await tick();
    expect(saveMarkdown).toHaveBeenCalled();
    expect(r.lastFrame()).toContain('Markdown saved');
  });

  it('approval gate: a/d decide', async () => {
    const { r, client, store } = setup();
    const ev = demoEvents()[0]!;
    store.getState().dispatch({ type: 'approval.pending', approval: { requestId: 'r1', event: ev, createdAt: ev.ts } });
    await tick();
    r.stdin.write('a'); await tick();
    expect(client.decideApproval).toHaveBeenCalledWith('r1', { decision: 'allow', by: 'tui' });
  });

  it('read-only mode ignores keys and says so', async () => {
    const { r, client } = setup('control', true);
    await tick();
    r.stdin.write(' '); await tick();
    expect(client.sendControl).not.toHaveBeenCalled();
    expect(r.lastFrame()).toContain('Read-only');
  });

  it('parses args and writes Markdown cards', async () => {
    expect(parseTuiArgs(['--demo', '--lang', 'en'])).toEqual({ demo: true, lang: 'en' });
    expect(parseTuiArgs(['http://x', '--lang=es'])).toEqual({ url: 'http://x', lang: 'es' });
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ac-tui-'));
    const p = await saveCardMarkdown('a/b', '# hi', dir);
    expect(await readFile(p, 'utf8')).toBe('# hi');
  });
});
