import { createContext, useContext, type ReactNode } from 'react';
import type { ApprovalDecision, ControlCommand } from '@agent-city/spec';
import { agentCityStore, getCurrentClient, t, type AgentCityStore, type EngineClient, type I18nKey } from '@agent-city/ui-core';
import { useAgentCity } from '@agent-city/ui-core/react';

export type Ctx = { store: AgentCityStore; client?: EngineClient };
const C = createContext<Ctx>({ store: agentCityStore });

export function AgentCityProvider({ store, client, children }: Partial<Ctx> & { children: ReactNode }) {
  return <C.Provider value={{ store: store ?? agentCityStore, client }}>{children}</C.Provider>;
}

export function useCtx(): Ctx {
  return useContext(C);
}

export function useSel<T>(sel: Parameters<typeof useAgentCity<T>>[0]): T {
  return useAgentCity(sel, useCtx().store);
}

export function useT(): (key: I18nKey | (string & {}), vars?: Record<string, string | number>) => string {
  const lang = useSel((s) => s.lang);
  return (key, vars) => t(key, lang, vars);
}

export function useActions() {
  const { client } = useCtx();
  const c = () => client ?? getCurrentClient();
  return {
    decide: (requestId: string, decision: ApprovalDecision['decision']) => c()?.decideApproval(requestId, { decision, by: 'ui' }),
    control: (sessionId: string, command: ControlCommand) => c()?.sendControl(sessionId, command),
  };
}
