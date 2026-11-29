import { redactSecrets, STEP_CATEGORIES, type AgentEvent, type StepCategory } from '@agentcity/spec';
import type { CityAgent } from './types.js';

function toCategory(c: unknown): StepCategory {
  return typeof c === 'string' && (STEP_CATEGORIES as readonly string[]).includes(c) ? (c as StepCategory) : 'other';
}

/**
 * Folds a list of events into the current state of every live agent.
 * Pure: does not mutate input. Unknown kinds are ignored; ended sessions are removed.
 * Fills `action`, `startedAt` (on step.start) and `lastStatus` (on step.end / denied approval).
 */
export function agentsFromEvents(events: readonly AgentEvent[]): CityAgent[] {
  const sorted = events
    .map((e, i) => ({ e, i }))
    .sort((a, b) => (a.e.ts < b.e.ts ? -1 : a.e.ts > b.e.ts ? 1 : a.i - b.i));
  const map = new Map<string, CityAgent>();
  const ended = new Set<string>();

  for (const { e } of sorted) {
    if (e.kind === 'session.end') {
      ended.add(e.session.id);
      for (const [k, a] of map) if (a.sessionId === e.session.id) map.delete(k);
      continue;
    }
    if (e.kind === 'session.start') ended.delete(e.session.id);
    else if (ended.has(e.session.id)) continue;

    // Teammates' agent ids arrive already scoped by the engine (peer:<handle>:<id>), so they never merge with local ones.
    const peer = e.peer?.handle;
    const id = e.agent.id;
    const prev = map.get(id);
    const a: CityAgent = prev ? { ...prev } : { id, tool: e.source.tool, sessionId: e.session.id, status: 'idle', ...(peer ? { peer } : {}) };
    if (e.agent.role) a.role = e.agent.role;
    if (e.agent.parentId) a.parentId = e.agent.parentId;

    switch (e.kind) {
      case 'step.start':
        a.status = 'working';
        a.startedAt = e.ts;
        if (e.step) {
          a.category = toCategory(e.step.category);
          if (e.step.action) a.action = redactSecrets(e.step.action);
          else delete a.action;
          if (e.step.target) a.target = redactSecrets(e.step.target);
          else delete a.target;
        }
        break;
      case 'step.end': {
        const s = e.step?.status;
        a.status = s === 'error' ? 'error' : s === 'blocked' ? 'blocked' : 'idle';
        a.lastStatus = s === 'error' ? 'error' : s === 'blocked' ? 'blocked' : 'ok';
        delete a.startedAt;
        break;
      }
      case 'approval.request':
        a.status = 'waiting';
        break;
      case 'approval.result':
        if (e.approval?.decision === 'deny') {
          a.status = 'blocked';
          a.lastStatus = 'blocked';
        } else a.status = 'working';
        break;
      default:
        break;
    }
    map.set(id, a);
  }
  return [...map.values()];
}
