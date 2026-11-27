import type { StepCategory } from '@agentcity/spec';
import type { CityAgent } from './types.js';

export type StationId = StepCategory | 'plaza' | 'tower';
export type Vec3 = [number, number, number];

const RADIUS = 9;
export const RING_CATEGORIES: readonly StepCategory[] = [
  'search', 'read', 'write', 'execute', 'test', 'plan', 'communicate', 'other',
];

/** Fixed positions: 8 stations on a ring, control tower in the centre, plaza in front of it. */
export const STATIONS: Record<StationId, Vec3> = (() => {
  const out = {} as Record<StationId, Vec3>;
  RING_CATEGORIES.forEach((c, i) => {
    const a = (i / RING_CATEGORIES.length) * Math.PI * 2;
    out[c] = [Math.round(Math.cos(a) * RADIUS * 100) / 100, 0, Math.round(Math.sin(a) * RADIUS * 100) / 100];
  });
  out.tower = [0, 0, 0];
  out.plaza = [0, 0, 3.5];
  return out;
})();

export const STATION_COLORS: Record<StepCategory, string> = {
  search: '#5b8def', read: '#c9a227', write: '#e07a3f', execute: '#7a7f8c',
  test: '#3fb68b', plan: '#4aa3c7', communicate: '#b15fd1', other: '#9aa0a6',
};

/** Maps any category string (including unknown/undefined) to a station. Never throws. */
export function stationForCategory(category: string | undefined | null): StepCategory {
  return typeof category === 'string' && (RING_CATEGORIES as readonly string[]).includes(category)
    ? (category as StepCategory)
    : 'other';
}

/** Where an agent should stand: idle goes back to the plaza, otherwise its category station. */
export function stationForAgent(agent: Pick<CityAgent, 'status' | 'category'>): StationId {
  if (agent.status === 'idle') return 'plaza';
  return stationForCategory(agent.category);
}

/** Deterministic small hash (FNV-1a). */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Target position for every agent; subagents stand close to their parent. */
export function layoutAgents(agents: readonly CityAgent[]): Map<string, Vec3> {
  const out = new Map<string, Vec3>();
  const byId = new Map(agents.map((a) => [a.id, a]));
  const place = (a: CityAgent): Vec3 => {
    const base = STATIONS[stationForAgent(a)];
    const ang = ((hash(a.id) % 360) / 360) * Math.PI * 2;
    const r = 1.6 + (hash(a.id + 'r') % 100) / 100;
    return [base[0] + Math.cos(ang) * r, 0, base[2] + Math.sin(ang) * r];
  };
  for (const a of agents) {
    const parent = a.parentId && a.parentId !== a.id ? byId.get(a.parentId) : undefined;
    if (parent) {
      const p = out.get(parent.id) ?? place(parent);
      const ang = ((hash(a.id) % 360) / 360) * Math.PI * 2;
      out.set(a.id, [p[0] + Math.cos(ang) * 0.8, 0, p[2] + Math.sin(ang) * 0.8]);
    } else {
      out.set(a.id, place(a));
    }
  }
  return out;
}

const TOOL_COLORS: Record<string, string> = {
  'claude-code': '#d97757', cursor: '#2f2f3a', codex: '#10a37f', gemini: '#4285f4',
  chatgpt: '#74aa9c', proxy: '#8e6cd8', sdk: '#e2b93b',
};

/** Colour per tool; unknown tools get a stable hue derived from the name. */
export function colorForTool(tool: string): string {
  return TOOL_COLORS[tool.toLowerCase()] ?? `hsl(${hash(tool) % 360}, 55%, 55%)`;
}

/** Keeps only the last path segment and truncates it. */
export function shortTarget(t: string | undefined, max = 24): string {
  if (!t) return '';
  const norm = t.replace(/\\/g, '/');
  const last = norm.split('/').filter(Boolean).pop() ?? norm;
  return last.length > max ? last.slice(0, max - 1) + '…' : last;
}
