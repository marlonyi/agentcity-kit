import type { AgentEvent } from '@agent-city/spec';
import type { PlaybackSpeed } from './state.js';
import { selectAllSelectedEvents } from './selectors.js';
import { agentCityStore, type AgentCityStore } from './store.js';

/** Real gaps longer than this are compressed so idle periods do not stall the video. */
export const MAX_GAP_MS = 1500;
export const MIN_GAP_MS = 16;

/** Wall-clock delay before showing event `index + 1`, at the given speed. */
export function playbackDelay(events: AgentEvent[], index: number, speed: PlaybackSpeed): number {
  const a = Date.parse(events[index]?.ts ?? '');
  const b = Date.parse(events[index + 1]?.ts ?? '');
  const gap = Number.isFinite(a) && Number.isFinite(b) ? Math.max(0, b - a) : 300;
  return Math.max(MIN_GAP_MS, Math.min(MAX_GAP_MS, gap) / speed);
}

export type ReplayPlayer = {
  play(): void;
  pause(): void;
  toggle(): void;
  setSpeed(speed: PlaybackSpeed): void;
  /** Moves the cursor (scrub). Keeps playing if it was playing. */
  seek(index: number): void;
  dispose(): void;
};

export type PlayerOptions = {
  store?: AgentCityStore;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (h: unknown) => void;
};

/**
 * Plays the selected session by advancing the existing replay cursor; every renderer (2D, 3D, TUI)
 * already follows the cursor through the selectors. State lives in `store.playback`.
 */
export function createReplayPlayer(opts: PlayerOptions = {}): ReplayPlayer {
  const store = opts.store ?? agentCityStore;
  const st = opts.setTimeout ?? ((fn, ms) => globalThis.setTimeout(fn, ms));
  const ct = opts.clearTimeout ?? ((h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>));
  let timer: unknown;
  let sessionId = store.getState().selectedSessionId;

  const stopTimer = () => { if (timer !== undefined) ct(timer); timer = undefined; };
  const max = () => Math.max(0, selectAllSelectedEvents(store.getState()).length - 1);
  const index = () => { const c = store.getState().cursor; return c === null ? max() : Math.min(c, max()); };

  const schedule = () => {
    stopTimer();
    const s = store.getState();
    if (!s.playback.playing) return;
    const i = index();
    if (i >= max()) { s.setPlayback({ playing: false }); return; }
    timer = st(() => {
      timer = undefined;
      const now = store.getState();
      if (!now.playback.playing || now.selectedSessionId !== sessionId) return;
      now.setCursor(Math.min(index() + 1, max()));
      schedule();
    }, playbackDelay(selectAllSelectedEvents(s), i, s.playback.speed));
  };

  const unsub = store.subscribe((s, prev) => {
    if (s.selectedSessionId !== prev.selectedSessionId) { sessionId = s.selectedSessionId; stopTimer(); }
    if (prev.playback.playing && !s.playback.playing) stopTimer();
  });

  const player: ReplayPlayer = {
    play() {
      const s = store.getState();
      sessionId = s.selectedSessionId;
      if (max() === 0) return;
      if (s.cursor === null || s.cursor >= max()) s.setCursor(0);
      s.setPlayback({ playing: true });
      schedule();
    },
    pause() { stopTimer(); store.getState().setPlayback({ playing: false }); },
    toggle() { if (store.getState().playback.playing) player.pause(); else player.play(); },
    setSpeed(speed) { store.getState().setPlayback({ speed }); if (store.getState().playback.playing) schedule(); },
    seek(i) {
      store.getState().setCursor(Math.max(0, Math.min(Math.round(i), max())));
      if (store.getState().playback.playing) schedule();
    },
    dispose() { stopTimer(); unsub(); },
  };
  return player;
}
