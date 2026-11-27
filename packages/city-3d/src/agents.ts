import { redactSecrets, STEP_CATEGORIES, type AgentEvent, type StepCategory } from '@agentcity/spec';
import type { CityAgent } from './types.js';

function toCategory(c: unknown): StepCategory {
  return typeof c === 'string' && (STEP_CATEGORIES as readonly string[]).includes(c) ? (c as StepCategory) : 'other';
}

/**
 * Folds a list of events into the current state of every live agent.
 * Pure: does not mutate input. Unknown kinds are ignored; ended sessions are removed.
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

    const id = e.agent.id;
    const prev = map.get(id);
    const a: CityAgent = prev ? { ...prev } : { id, tool: e.source.tool, sessionId: e.session.id, status: 'idle' };
    if (e.agent.role) a.role = e.agent.role;
    if (e.agent.parentId) a.parentId = e.agent.parentId;

    switch (e.kind) {
      case 'step.start':
        a.status = 'working';
        if (e.step) {
          a.category = toCategory(e.step.category);
          if (e.step.target) a.target = redactSecrets(e.step.target);
          else delete a.target;
        }
        break;
      case 'step.end': {
        const s = e.step?.status;
        a.status = s === 'error' ? 'error' : s === 'blocked' ? 'blocked' : 'idle';
        break;
      }
      case 'approval.request':
        a.status = 'waiting';
        break;
      case 'approval.result':
        a.status = e.approval?.decision === 'deny' ? 'blocked' : 'working';
        break;
      default:
        break;
    }
    map.set(id, a);
  }
  return [...map.values()];
}
