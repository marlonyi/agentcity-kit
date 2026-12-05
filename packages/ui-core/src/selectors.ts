import type { AgentEvent, PendingApproval, PlanNode, SessionSummary } from '@agent-city/spec';
import type { AgentCityState } from './state.js';
import { deriveAgents, derivePlan, deriveTimeline, planTree, type AgentView, type PlanTreeNode, type TimelineEntry } from './derive.js';

/** Memoizes on reference equality of the inputs (selectors must be stable for React). */
function memo<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  let last: A | undefined;
  let result!: R;
  return (...args: A) => {
    if (last && last.length === args.length && last.every((v, i) => Object.is(v, args[i]))) return result;
    last = args;
    result = fn(...args);
    return result;
  };
}

const EMPTY: AgentEvent[] = [];

export const selectSessions = memo((sessions: Record<string, SessionSummary>): SessionSummary[] =>
  Object.values(sessions).sort((a, b) => (a.lastEventAt < b.lastEventAt ? 1 : a.lastEventAt > b.lastEventAt ? -1 : 0)));
export const sessionsOf = (s: AgentCityState): SessionSummary[] => selectSessions(s.sessions);

export const selectSelectedSession = (s: AgentCityState): SessionSummary | undefined =>
  s.selectedSessionId ? s.sessions[s.selectedSessionId] : undefined;

/** All (live) events of the selected session. */
export const selectAllSelectedEvents = (s: AgentCityState): AgentEvent[] =>
  (s.selectedSessionId ? s.events[s.selectedSessionId] : undefined) ?? EMPTY;

const sliceAt = memo((events: AgentEvent[], cursor: number | null): AgentEvent[] =>
  cursor === null || cursor >= events.length - 1 ? events : events.slice(0, Math.max(0, cursor + 1)));

/** Events of the selected session as seen at the replay cursor. */
export const selectVisibleEvents = (s: AgentCityState): AgentEvent[] => sliceAt(selectAllSelectedEvents(s), s.cursor);

const approvalsList = memo((approvals: Record<string, PendingApproval>): PendingApproval[] =>
  Object.values(approvals).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)));
export const selectPendingApprovals = (s: AgentCityState): PendingApproval[] => approvalsList(s.approvals);

const approvalsForSession = memo((list: PendingApproval[], sid: string | undefined) =>
  sid ? list.filter((a) => a.event.session.id === sid) : list);
export const selectSessionApprovals = (s: AgentCityState): PendingApproval[] =>
  approvalsForSession(selectPendingApprovals(s), s.selectedSessionId);

const agentsAt = memo((events: AgentEvent[], pending: PendingApproval[], live: boolean): AgentView[] =>
  deriveAgents(events, live ? pending : []));
export const selectAgents = (s: AgentCityState): AgentView[] =>
  agentsAt(selectVisibleEvents(s), selectSessionApprovals(s), s.cursor === null);

const planAt = memo(derivePlan);
export const selectPlan = (s: AgentCityState): PlanNode[] => planAt(selectVisibleEvents(s));
const treeAt = memo(planTree);
export const selectPlanTree = (s: AgentCityState): PlanTreeNode[] => treeAt(selectPlan(s));

const timelineAt = memo(deriveTimeline);
export const selectTimeline = (s: AgentCityState): TimelineEntry[] => timelineAt(selectVisibleEvents(s));

export type ReplayInfo = { live: boolean; index: number; max: number; ts?: string };
const replayInfo = memo((events: AgentEvent[], cursor: number | null): ReplayInfo => {
  const max = Math.max(0, events.length - 1);
  const index = cursor === null ? max : Math.min(cursor, max);
  return { live: cursor === null, index, max, ts: events[index]?.ts };
});
export const selectReplay = (s: AgentCityState): ReplayInfo => replayInfo(selectAllSelectedEvents(s), s.cursor);

/** Compact snapshot for renderers (2D, 3D, TUI) of the selected session at the cursor. */
export type SceneState = {
  sessionId?: string;
  agents: AgentView[];
  plan: PlanNode[];
  approvals: PendingApproval[];
  events: AgentEvent[];
  live: boolean;
};
const scene = memo((sessionId: string | undefined, agents: AgentView[], plan: PlanNode[], approvals: PendingApproval[], events: AgentEvent[], live: boolean): SceneState =>
  ({ sessionId, agents, plan, approvals, events, live }));
export const selectScene = (s: AgentCityState): SceneState =>
  scene(s.selectedSessionId, selectAgents(s), selectPlan(s), selectSessionApprovals(s), selectVisibleEvents(s), s.cursor === null);

/** Session name for lists and headers: "project" (or id), prefixed by the teammate's handle for team-city sessions. */
export function sessionLabel(s: { id: string; project?: string; peer?: string }): string {
  // teammates' ids: peer:<handle>:<id> (LAN team city) or peer:srv:<handle>:<id> (team server)
  const base = s.project ?? (s.peer ? s.id.replace(`peer:srv:${s.peer}:`, '').replace(`peer:${s.peer}:`, '') : s.id);
  return s.peer ? `${s.peer} · ${base}` : base;
}

/** An agent id as people should read it: teammates' ids drop their internal `peer:[srv:]<handle>:` prefix. */
export function agentDisplayId(id: string): string {
  return id.replace(/^peer:(?:srv:)?[^:]+:/, '');
}
