import type { AgentEvent, PendingApproval, ServerMessage, SessionSummary } from '@agent-city/spec';
import { MAX_EVENTS_PER_SESSION, type AgentCityState } from './state.js';

function insertEvent(list: AgentEvent[], ev: AgentEvent): AgentEvent[] {
  if (list.some((e) => e.id === ev.id)) return list;
  const last = list[list.length - 1];
  const next = !last || last.ts <= ev.ts
    ? [...list, ev]
    : [...list, ev].sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));
  return next.length > MAX_EVENTS_PER_SESSION ? next.slice(next.length - MAX_EVENTS_PER_SESSION) : next;
}

function summaryFromEvent(prev: SessionSummary | undefined, ev: AgentEvent): SessionSummary {
  const agents = prev?.agents.includes(ev.agent.id) ? prev.agents : [...(prev?.agents ?? []), ev.agent.id];
  return {
    id: ev.session.id,
    tool: prev?.tool ?? ev.source.tool,
    project: prev?.project ?? ev.session.project,
    cwd: prev?.cwd ?? ev.session.cwd,
    startedAt: prev?.startedAt ?? ev.ts,
    lastEventAt: !prev || ev.ts > prev.lastEventAt ? ev.ts : prev.lastEventAt,
    endedAt:
      ev.kind === 'session.end'
        ? ev.ts
        : prev?.endedAt &&
            (ev.kind === 'session.start' || ev.kind === 'step.start' || ev.kind === 'step.end' || ev.kind === 'agent.spawn') &&
            ev.ts > prev.endedAt
          ? undefined
          : prev?.endedAt,
    eventCount: (prev?.eventCount ?? 0) + 1,
    agents,
    paused: prev?.paused,
    ...(prev?.peer ?? ev.peer?.handle ? { peer: prev?.peer ?? ev.peer?.handle } : {}),
  };
}

function applyEvent(state: AgentCityState, ev: AgentEvent): AgentCityState {
  if (!ev?.session?.id || !ev.agent?.id) return state;
  const sid = ev.session.id;
  const prevList = state.events[sid] ?? [];
  const list = insertEvent(prevList, ev);
  if (list === prevList) return state;
  let approvals = state.approvals;
  if (ev.kind === 'approval.result' && ev.approval && approvals[ev.approval.requestId]) {
    approvals = { ...approvals };
    delete approvals[ev.approval.requestId];
  }
  return {
    ...state,
    events: { ...state.events, [sid]: list },
    sessions: { ...state.sessions, [sid]: summaryFromEvent(state.sessions[sid], ev) },
    approvals,
    // Follow the session that is actually doing something, unless the user pinned one or is replaying.
    selectedSessionId: state.followLive && state.cursor === null ? sid : (state.selectedSessionId ?? sid),
  };
}

function byId<T>(items: T[], key: (t: T) => string): Record<string, T> {
  const out: Record<string, T> = {};
  for (const it of items) out[key(it)] = it;
  return out;
}

/** Pure reducer for engine messages. Unknown message types return the same state. */
export function reduce(state: AgentCityState, msg: ServerMessage): AgentCityState {
  switch (msg?.type) {
    case 'hello': {
      const serverSessions = byId(msg.sessions ?? [], (x) => x.id);
      let s: AgentCityState = {
        ...state,
        health: msg.health,
        sessions: { ...state.sessions, ...serverSessions },
        approvals: byId(msg.approvals ?? [], (a: PendingApproval) => a.requestId),
      };
      for (const ev of msg.recent ?? []) s = applyEvent(s, ev);
      // Server summaries are authoritative (counts, paused...).
      s = { ...s, sessions: { ...s.sessions, ...serverSessions } };
      if (!s.selectedSessionId) {
        const latest = Object.values(s.sessions).sort((a, b) => (a.lastEventAt < b.lastEventAt ? 1 : -1))[0];
        if (latest) s = { ...s, selectedSessionId: latest.id };
      }
      return s;
    }
    case 'event':
      return msg.event ? applyEvent(state, msg.event) : state;
    case 'approval.pending':
      return { ...state, approvals: { ...state.approvals, [msg.approval.requestId]: msg.approval } };
    case 'approval.resolved': {
      if (!state.approvals[msg.requestId]) return state;
      const approvals = { ...state.approvals };
      delete approvals[msg.requestId];
      return { ...state, approvals };
    }
    case 'session.update':
      return {
        ...state,
        sessions: { ...state.sessions, [msg.session.id]: msg.session },
        selectedSessionId: state.selectedSessionId ?? msg.session.id,
      };
    default:
      return state;
  }
}

/** Merges a full replay for a session (GET /sessions/:id/events). */
export function loadSessionEvents(state: AgentCityState, sessionId: string, events: AgentEvent[]): AgentCityState {
  let list: AgentEvent[] = state.events[sessionId] ?? [];
  for (const ev of events) if (ev?.session?.id === sessionId) list = insertEvent(list, ev);
  return { ...state, events: { ...state.events, [sessionId]: list } };
}
