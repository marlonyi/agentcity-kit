import { createStore, type StoreApi } from 'zustand/vanilla';
import type { AgentEvent, Lesson, ServerMessage, SessionSummary } from '@agentcity/spec';
import { initialState, type AgentCityState, type ConnectionState, type Lang, type PlaybackState } from './state.js';
import { loadSessionEvents, reduce } from './reducer.js';

export type AgentCityActions = {
  dispatch: (msg: ServerMessage) => void;
  setConnection: (c: Partial<ConnectionState>) => void;
  selectSession: (id: string | undefined) => void;
  /** Go back to following the session with the newest live activity. */
  followLiveSessions: () => void;
  /** null = follow live. */
  setCursor: (index: number | null) => void;
  setLang: (lang: Lang) => void;
  loadEvents: (sessionId: string, events: AgentEvent[]) => void;
  reset: () => void;
  setLessons: (lessons: Lesson[], status?: AgentCityState['lessonsStatus']) => void;
  setLessonsStatus: (status: AgentCityState['lessonsStatus']) => void;
  /** Replaces (by id) or prepends a lesson. */
  upsertLesson: (lesson: Lesson) => void;
  /** Merges summaries (e.g. GET /sessions) without changing the selection. */
  mergeSessions: (sessions: SessionSummary[]) => void;
  setPlayback: (p: Partial<PlaybackState>) => void;
  /** Forgets one session (events, summary, approvals); keeps everything else. */
  dropSession: (id: string) => void;
};

export type AgentCityStore = StoreApi<AgentCityState & AgentCityActions>;

export function createAgentCityStore(init?: Partial<AgentCityState>): AgentCityStore {
  return createStore<AgentCityState & AgentCityActions>()((set) => ({
    ...initialState(),
    ...init,
    dispatch: (msg) => set((s) => reduce(s, msg)),
    setConnection: (c) => set((s) => ({ connection: { ...s.connection, ...c } })),
    selectSession: (id) => set((s) => ({ selectedSessionId: id, followLive: id === undefined, cursor: null, playback: { ...s.playback, playing: false } })),
    followLiveSessions: () => set((s) => {
      const latest = Object.values(s.sessions).sort((a, b) => (a.lastEventAt < b.lastEventAt ? 1 : -1))[0];
      return { followLive: true, cursor: null, ...(latest ? { selectedSessionId: latest.id } : {}) };
    }),
    setCursor: (index) => set({ cursor: index }),
    setLang: (lang) => set({ lang }),
    loadEvents: (sessionId, events) => set((s) => loadSessionEvents(s, sessionId, events)),
    reset: () => set((s) => ({ ...initialState(s.lang), ...init })),
    setLessons: (lessons, status = 'ready') => set({ lessons, lessonsStatus: status }),
    setLessonsStatus: (lessonsStatus) => set({ lessonsStatus }),
    upsertLesson: (lesson) => set((s) => ({
      lessons: s.lessons.some((l) => l.id === lesson.id) ? s.lessons.map((l) => (l.id === lesson.id ? lesson : l)) : [lesson, ...s.lessons],
    })),
    mergeSessions: (list) => set((s) => {
      const sessions = { ...s.sessions };
      for (const x of list) if (x && typeof x.id === 'string') sessions[x.id] = { ...sessions[x.id], ...x };
      return { sessions };
    }),
    dropSession: (id) => set((s) => {
      const sessions = { ...s.sessions };
      const events = { ...s.events };
      delete sessions[id];
      delete events[id];
      const approvals = Object.fromEntries(Object.entries(s.approvals).filter(([, a]) => a.event?.session?.id !== id));
      const selected = s.selectedSessionId === id;
      return { sessions, events, approvals, selectedSessionId: selected ? undefined : s.selectedSessionId, cursor: selected ? null : s.cursor };
    }),
    setPlayback: (p) => set((s) => ({ playback: { ...s.playback, ...p } })),
  }));
}

/** Default shared store. */
export const agentCityStore: AgentCityStore = createAgentCityStore();
