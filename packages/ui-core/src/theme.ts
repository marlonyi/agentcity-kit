import type { StepCategory } from '@agentcity/spec';
import { STEP_CATEGORIES } from '@agentcity/spec';
import { safeCategory } from './derive.js';

/** Same palette as the 3D city stations (city-3d STATION_COLORS), so 2D and 3D read alike. */
export const CATEGORY_COLORS: Record<StepCategory, string> = {
  search: '#5b8def', read: '#c9a227', write: '#e07a3f', execute: '#7a7f8c',
  test: '#3fb68b', plan: '#4aa3c7', communicate: '#b15fd1', other: '#9aa0a6',
};
/** Lighter variants with AA contrast on the dark theme, for text and outlines. */
export const CATEGORY_TEXT_COLORS: Record<StepCategory, string> = {
  search: '#8fb2ff', read: '#e8c55a', write: '#ffa271', execute: '#b8bdc9',
  test: '#6fdcb0', plan: '#7fcbea', communicate: '#d79cf0', other: '#c3c8cf',
};

export const categoryColor = (c: string | undefined): string => CATEGORY_COLORS[safeCategory(c)];

const TOOL_COLORS: Record<string, string> = {
  'claude-code': '#d97757', cursor: '#8a8aa3', codex: '#10a37f', gemini: '#4285f4',
  'gemini-cli': '#4285f4', chatgpt: '#74aa9c', proxy: '#8e6cd8', sdk: '#e2b93b',
};

/** Deterministic small hash (FNV-1a), same as the city. */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Colour per tool; unknown tools get a stable hue derived from the name (matches city-3d colorForTool). */
export function toolColor(tool: string | undefined): string {
  const t = (tool ?? 'unknown').toLowerCase();
  return TOOL_COLORS[t] ?? `hsl(${hashString(t) % 360}, 55%, 55%)`;
}

export type MapStationId = StepCategory | 'tower' | 'plaza';
export type MapPoint = { x: number; y: number };

/** Top-down layout of the same city as the 3D view: 8 stations on a ring, tower in the centre, plaza in front. */
export const MAP_SIZE = { width: 1000, height: 640 } as const;
export const MAP_STATIONS: Record<MapStationId, MapPoint> = (() => {
  const out = {} as Record<MapStationId, MapPoint>;
  const cx = MAP_SIZE.width / 2;
  const cy = MAP_SIZE.height / 2;
  STEP_CATEGORIES.forEach((c, i) => {
    // Same angle order as the 3D ring (x = cos, z = sin -> y on the map).
    const a = (i / STEP_CATEGORIES.length) * Math.PI * 2;
    out[c] = { x: Math.round(cx + Math.cos(a) * 380), y: Math.round(cy - 30 + Math.sin(a) * 215) };
  });
  out.tower = { x: cx, y: cy - 75 };
  out.plaza = { x: cx, y: cy + 62 };
  return out;
})();

/** Where an agent stands on the 2D map for a given activity. Unknown categories go to the generic station. */
export function mapStationFor(activity: { kind: string; category?: string }): MapStationId {
  if (activity.kind === 'step') return safeCategory(activity.category);
  if (activity.kind === 'waiting' || activity.kind === 'blocked') return 'tower';
  return 'plaza';
}

/** Position of the n-th agent at a station (small fan around it so avatars do not overlap). */
export function mapSlot(station: MapStationId, index: number): MapPoint {
  const base = MAP_STATIONS[station];
  const dx = station === 'tower' ? 120 : 0;
  const dy = station === 'plaza' ? 0 : station === 'tower' ? 0 : 92;
  if (index === 0) return { x: base.x + dx, y: base.y + dy };
  const side = index % 2 === 1 ? 1 : -1;
  const step = Math.ceil(index / 2);
  return { x: Math.round(base.x + dx + side * step * 80), y: Math.round(base.y + dy + (step % 2) * 24) };
}
