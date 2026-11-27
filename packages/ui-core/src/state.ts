import type { AgentEvent, HealthResponse, PendingApproval, SessionSummary } from '@agentcity/spec';

export type ConnectionStatus = 'connecting' | 'open' | 'closed';
export type Lang = 'es' | 'en';

export type ConnectionState = {
  status: ConnectionStatus;
  url?: string;
  /** Consecutive failed attempts (resets on open). */
  attempts: number;
  /** Delay before the next reconnection attempt, if scheduled. */
  retryInMs?: number;
  demo?: boolean;
};

export type AgentCityState = {
  connection: ConnectionState;
  health?: HealthResponse;
  sessions: Record<string, SessionSummary>;
  /** Events per session, sorted by ts, capped at MAX_EVENTS_PER_SESSION. */
  events: Record<string, AgentEvent[]>;
  approvals: Record<string, PendingApproval>;
  selectedSessionId?: string;
  /** Replay cursor: index (inclusive) into the selected session events; null = live. */
  cursor: number | null;
  lang: Lang;
};

export const MAX_EVENTS_PER_SESSION = 5000;

export function initialState(lang: Lang = 'es'): AgentCityState {
  return { connection: { status: 'closed', attempts: 0 }, sessions: {}, events: {}, approvals: {}, cursor: null, lang };
}
