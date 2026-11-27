import { useSyncExternalStore } from 'react';
import type { AgentCityState } from './state.js';
import { agentCityStore, type AgentCityActions, type AgentCityStore } from './store.js';

type Full = AgentCityState & AgentCityActions;

/** React binding. Selectors must return stable references (use the exported memoized selectors). */
export function useAgentCity<T>(selector: (s: Full) => T, store: AgentCityStore = agentCityStore): T {
  return useSyncExternalStore(store.subscribe, () => selector(store.getState()), () => selector(store.getState()));
}
