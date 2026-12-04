import type { WorldAgent } from './types.js';

/**
 * Real tool calls are often shorter than a walk across town (a Read takes ~0.3 s). Each activity stays on screen for
 * at least HOLD_MS so the character reaches the house and is seen working before going back to the plaza.
 */
export const HOLD_MS = 6000;

export type Held = { agent: WorldAgent; until: number };

/**
 * Agents to draw: an agent that just went idle keeps showing its last activity until its hold expires. Waiting,
 * blocked and error states show at once (they matter more than the hold). Mutates `held` with the latest activity.
 */
export function holdActivity(held: Map<string, Held>, agents: readonly WorldAgent[], now: number, ms = HOLD_MS): WorldAgent[] {
  const seen = new Set<string>();
  const out = agents.map((a) => {
    seen.add(a.id);
    const prev = held.get(a.id);
    if (a.status !== 'idle') {
      const changed = !prev || prev.agent.status !== a.status || prev.agent.category !== a.category || prev.agent.target !== a.target;
      held.set(a.id, { agent: a, until: changed ? now + ms : prev.until });
      return a;
    }
    if (prev && prev.until > now && prev.agent.status === 'working') {
      // keep walking to the house, but the console shows the real, up-to-date terminal
      return { ...prev.agent, ...(a.lastStatus ? { lastStatus: a.lastStatus } : {}), ...(a.recent ? { recent: a.recent } : {}) };
    }
    held.delete(a.id);
    return a;
  });
  for (const id of held.keys()) if (!seen.has(id)) held.delete(id);
  return out;
}

/** Time of the next hold expiry after `now`, if any (to schedule a redraw). */
export function nextExpiry(held: Map<string, Held>, now: number): number | undefined {
  let next: number | undefined;
  for (const h of held.values()) if (h.until > now && (next === undefined || h.until < next)) next = h.until;
  return next;
}
