import { createStore, type StoreApi } from 'zustand/vanilla';
import type { AgentEvent, ServerMessage } from '@agentcity/spec';
import { initialState, type AgentCityState, type ConnectionState, type Lang } from './state.js';
import { loadSessionEvents, reduce } from './reducer.js';

export type AgentCityActions = {
  dispatch: (msg: ServerMessage) => void;
  setConnection: (c: Partial<ConnectionState>) => void;
  selectSession: (id: string | undefined) => void;
  /** null = follow live. */
  setCursor: (index: number | null) => void;
  setLang: (lang: Lang) => void;
  loadEvents: (sessionId: string, events: AgentEvent[]) => void;
  reset: () => void;
};

export type AgentCityStore = StoreApi<AgentCityState & AgentCityActions>;

export function createAgentCityStore(init?: Partial<AgentCityState>): AgentCityStore {
  return createStore<AgentCityState & AgentCityActions>()((set) => ({
    ...initialState(),
    ...init,
    dispatch: (msg) => set((s) => reduce(s, msg)),
    setConnection: (c) => set((s) => ({ connection: { ...s.connection, ...c } })),
    selectSession: (id) => set({ selectedSessionId: id, cursor: null }),
    setCursor: (index) => set({ cursor: index }),
    setLang: (lang) => set({ lang }),
    loadEvents: (sessionId, events) => set((s) => loadSessionEvents(s, sessionId, events)),
    reset: () => set({ ...initialState(), ...init }),
  }));
}

/** Default shared store. */
export const agentCityStore: AgentCityStore = createAgentCityStore();
