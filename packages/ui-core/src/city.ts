import type { PendingApproval, SessionSummary, StepCategory } from '@agent-city/spec';
import type { AgentCityState } from './state.js';
import { deriveAgents, type AgentView } from './derive.js';
import { selectSessions } from './selectors.js';

export type CityAgentStatusLike = 'idle' | 'working' | 'waiting' | 'blocked' | 'error';

/** Shape of the town agent (`WorldAgent` in world-retro) plus the fields the city may use (action, lastStatus, startedAt). Built here so
 * renderers never talk to adapters, only to ui-core state. */
export type CityAgentInput = {
  id: string;
  role?: string;
  parentId?: string;
  tool: string;
  sessionId: string;
  status: CityAgentStatusLike;
  category?: StepCategory;
  target?: string;
  action?: string;
  lastStatus?: 'ok' | 'error' | 'blocked';
  /** When the current step started (ISO), for "for 3 s" labels and progress. */
  startedAt?: string;
  /** Teammate handle (team city): the avatar's name is shown as "ana · coder". */
  peer?: string;
  /** Model reported by the agent (e.g. claude-opus-4-1), shown next to its name. */
  model?: string;
  /** Last tool calls, oldest first, for the town's console. */
  recent?: { action: string; target?: string; status: 'running' | 'ok' | 'error' | 'blocked' | 'cancelled' }[];
};

export function toCityAgent(a: AgentView, sessionId: string, tool: string, peer?: string): CityAgentInput {
  const act = a.activity;
  const status: CityAgentStatusLike =
    act.kind === 'step' ? 'working' : act.kind === 'waiting' ? 'waiting' : act.kind === 'blocked' ? 'blocked'
      : a.lastStatus === 'error' ? 'error' : 'idle';
  const out: CityAgentInput = { id: a.id, tool, sessionId, status, ...(peer ? { peer } : {}) };
  if (a.role) out.role = a.role;
  if (a.parentId) out.parentId = a.parentId;
  if (a.model) out.model = a.model;
  if (a.recent?.length) out.recent = a.recent.map((r) => ({ ...r }));
  if (act.kind === 'step') { out.category = act.category; out.action = act.action; out.startedAt = act.since; }
  if ((act.kind === 'step' || act.kind === 'waiting') && act.target) out.target = act.target;
  if (act.kind === 'waiting' && act.action) out.action = act.action;
  if (!out.action && a.lastAction) out.action = a.lastAction;
  if (a.lastStatus && a.lastStatus !== 'cancelled') out.lastStatus = a.lastStatus;
  return out;
}

const cache = new WeakMap<AgentView[], Map<string, CityAgentInput[]>>();
/** Memoized per agents array so the 3D scene only re-renders when state changes. */
export function toCityAgents(agents: AgentView[], session?: Pick<SessionSummary, 'id' | 'tool' | 'peer'>): CityAgentInput[] {
  const key = `${session?.id ?? ''}\u0000${session?.tool ?? 'unknown'}\u0000${session?.peer ?? ''}`;
  let m = cache.get(agents);
  if (!m) { m = new Map(); cache.set(agents, m); }
  let out = m.get(key);
  if (!out) { out = agents.map((a) => toCityAgent(a, session?.id ?? '', session?.tool ?? 'unknown', session?.peer)); m.set(key, out); }
  return out;
}

/** Main agent of a session: the root (no parent) with the most steps; falls back to the first agent. */
export function mainAgentId(agents: AgentView[]): string | undefined {
  const roots = agents.filter((a) => !a.parentId || !agents.some((b) => b.id === a.parentId));
  const pool = roots.length ? roots : agents;
  return [...pool].sort((a, b) => b.stepCount - a.stepCount)[0]?.id;
}

export type CitySession = { session: SessionSummary; agents: AgentView[]; approvals: PendingApproval[] };

let lastIn: [unknown, unknown, unknown] | undefined;
let lastOut: CitySession[] = [];
/** Every session with its live agents (city mode). Memoized on sessions/events/approvals references. */
export function selectCityOverview(s: AgentCityState): CitySession[] {
  if (lastIn && lastIn[0] === s.sessions && lastIn[1] === s.events && lastIn[2] === s.approvals) return lastOut;
  const approvals = Object.values(s.approvals);
  lastOut = selectSessions(s.sessions).map((session) => {
    const ap = approvals.filter((a) => a.event?.session?.id === session.id);
    return { session, agents: deriveAgents(s.events[session.id] ?? [], ap), approvals: ap };
  });
  lastIn = [s.sessions, s.events, s.approvals];
  return lastOut;
}

const allCache = new WeakMap<CitySession[], CityAgentInput[]>();
/** Every agent of every session as city agents (city mode in 3D). */
export function selectAllCityAgents(s: AgentCityState): CityAgentInput[] {
  const ov = selectCityOverview(s);
  let out = allCache.get(ov);
  if (!out) {
    const seen = new Set<string>();
    out = ov.flatMap((c) => {
      const list = toCityAgents(c.agents, c.session);
      const clash = list.some((a) => seen.has(a.id));
      const suffix = `·${c.session.id.slice(0, 8)}`;
      const fixed = clash
        ? list.map((a) => ({ ...a, id: a.id + suffix, ...(a.parentId ? { parentId: a.parentId + suffix } : {}) }))
        : list;
      for (const a of fixed) seen.add(a.id);
      return fixed;
    });
    allCache.set(ov, out);
  }
  return out;
}
