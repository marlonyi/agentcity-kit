import type { StepCategory } from '@agentcity/spec';
import type { CityAgent } from './types.js';

export type StationId = StepCategory | 'plaza' | 'tower';
export type Vec3 = [number, number, number];

/** Radius of the station ring, of the ring road and of the work spots (in front of each building). */
export const STATION_RADIUS = 9;
export const ROAD_RADIUS = 6;
export const WORK_RADIUS = 7.35;
/** Angle of the avenue that joins the ring road with the plaza and the control tower (towards +z, the camera). */
export const AVENUE_ANGLE = Math.PI / 2;

export const RING_CATEGORIES: readonly StepCategory[] = [
  'search', 'read', 'write', 'execute', 'test', 'plan', 'communicate', 'other',
];

// The avenue (angle PI/2) would collide with a station, so the ring is shifted half a slot.
const angleOf = (i: number): number => ((i + 0.5) / RING_CATEGORIES.length) * Math.PI * 2;

/** Angle (radians; x = cos, z = sin) of a ring station. */
export function stationAngle(c: StepCategory): number {
  return angleOf(Math.max(0, RING_CATEGORIES.indexOf(c)));
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

/** Fixed positions: 8 stations on a ring, control tower in the centre, plaza on the avenue. */
export const STATIONS: Record<StationId, Vec3> = (() => {
  const out = {} as Record<StationId, Vec3>;
  RING_CATEGORIES.forEach((c, i) => {
    const a = angleOf(i);
    out[c] = [r2(Math.cos(a) * STATION_RADIUS), 0, r2(Math.sin(a) * STATION_RADIUS)];
  });
  out.tower = [0, 0, 0];
  out.plaza = [0, 0, 3.6];
  return out;
})();

export const STATION_COLORS: Record<StepCategory, string> = {
  search: '#5b8def', read: '#c9a227', write: '#e07a3f', execute: '#8a8f9c',
  test: '#3fb68b', plan: '#4aa3c7', communicate: '#b15fd1', other: '#9aa0a6',
};

/** Maps any category string (including unknown/undefined) to a station. Never throws. */
export function stationForCategory(category: string | undefined | null): StepCategory {
  return typeof category === 'string' && (RING_CATEGORIES as readonly string[]).includes(category)
    ? (category as StepCategory)
    : 'other';
}

/** Where an agent should be: idle at the plaza, waiting in the tower queue, otherwise its category station. */
export function stationForAgent(agent: Pick<CityAgent, 'status' | 'category'>): StationId {
  if (agent.status === 'idle') return 'plaza';
  if (agent.status === 'waiting') return 'tower';
  return stationForCategory(agent.category);
}

/** Deterministic small hash (FNV-1a). */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export type Spot = { pos: Vec3; /** heading (rotation.y) the avatar faces once there */ face: number };

/** Heading (rotation around Y, three.js convention: 0 looks at +z) from `a` towards `b`. */
export function headingTo(a: Vec3, b: Vec3): number {
  return Math.atan2(b[0] - a[0], b[2] - a[2]);
}

function workSpot(c: StepCategory, slot: number, count: number): Spot {
  const a = stationAngle(c);
  const row = Math.floor(slot / 4);
  const inRow = Math.min(4, count - row * 4);
  const lateral = ((slot % 4) - (inRow - 1) / 2) * 0.75;
  const r = WORK_RADIUS - row * 0.6;
  const pos: Vec3 = [
    r2(Math.cos(a) * r - Math.sin(a) * lateral), 0, r2(Math.sin(a) * r + Math.cos(a) * lateral),
  ];
  return { pos, face: headingTo(pos, STATIONS[c]) };
}

function queueSpot(k: number, n: number): Spot {
  // a row across the avenue in front of the tower door, wrapping into a second row behind
  const row = Math.floor(k / 4);
  const inRow = Math.min(4, n - row * 4);
  const pos: Vec3 = [r2(((k % 4) - (inRow - 1) / 2) * 1.05), 0, r2(1.75 + row * 0.95)];
  return { pos, face: Math.PI }; // facing the tower door (towards -z)
}

function plazaSpot(id: string, k: number): Spot {
  const centre: Vec3 = [STATIONS.plaza[0], 0, STATIONS.plaza[2] + 0.3];
  const ang = k * 2.4 + (hash(id) % 100) / 100;
  const r = 0.75 + (k % 3) * 0.4;
  const pos: Vec3 = [r2(centre[0] + Math.cos(ang) * r), 0, r2(centre[2] + Math.sin(ang) * r * 0.7)];
  return { pos, face: headingTo(pos, centre) };
}

/**
 * Target spot for every agent. Agents at the same station stand side by side in front of the door,
 * agents waiting for approval queue at the control tower, idle agents chat at the plaza.
 */
export function layoutSpots(agents: readonly CityAgent[]): Map<string, Spot> {
  const out = new Map<string, Spot>();
  const groups = new Map<StationId, CityAgent[]>();
  for (const a of agents) {
    const s = stationForAgent(a);
    const g = groups.get(s);
    if (g) g.push(a);
    else groups.set(s, [a]);
  }
  for (const [s, list] of groups) {
    list.forEach((a, k) => {
      out.set(a.id, s === 'tower' ? queueSpot(k, list.length) : s === 'plaza' ? plazaSpot(a.id, k) : workSpot(s, k, list.length));
    });
  }
  return out;
}

/** Target position for every agent (kept for compatibility; see layoutSpots). */
export function layoutAgents(agents: readonly CityAgent[]): Map<string, Vec3> {
  const out = new Map<string, Vec3>();
  for (const [id, s] of layoutSpots(agents)) out.set(id, s.pos);
  return out;
}

/* ------------------------------------------------------------------ roads */

const polar = (p: Vec3): { r: number; a: number } => ({ r: Math.hypot(p[0], p[2]), a: Math.atan2(p[2], p[0]) });
const onRing = (a: number): Vec3 => [r2(Math.cos(a) * ROAD_RADIUS), 0, r2(Math.sin(a) * ROAD_RADIUS)];

/** Signed shortest angular difference b - a in (-PI, PI]. */
export function angDiff(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

const isInner = (p: Vec3): boolean => Math.hypot(p[0], p[2]) < ROAD_RADIUS - 0.3;

/**
 * Walking route along the streets: leave by the spoke of the current station (or by the avenue from the
 * plaza/tower), follow the ring road the short way round and enter by the destination's spoke.
 * Returns waypoints including both ends. Pure and total: any input gives a valid route.
 */
export function routeBetween(from: Vec3, to: Vec3): Vec3[] {
  if (Math.hypot(to[0] - from[0], to[2] - from[2]) < 0.05) return [from, to];
  const fi = isInner(from);
  const ti = isInner(to);
  if (fi && ti) return [from, to]; // open square between plaza and tower
  const a1 = fi ? AVENUE_ANGLE : polar(from).a;
  const a2 = ti ? AVENUE_ANGLE : polar(to).a;
  const d = angDiff(a1, a2);
  if (!fi && !ti && Math.abs(d) < 0.2) return [from, to]; // same station, next slot
  const avenue = (p: Vec3): Vec3 => [r2(p[0] * 0.3), 0, r2(Math.max(p[2], 4.8))];
  const pts: Vec3[] = [from];
  if (fi) pts.push(avenue(from));
  pts.push(onRing(a1));
  const steps = Math.ceil(Math.abs(d) / (Math.PI / 12));
  for (let i = 1; i < steps; i++) pts.push(onRing(a1 + (d * i) / steps));
  pts.push(onRing(a2));
  if (ti) pts.push(avenue(to));
  pts.push(to);
  return pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1]![0], p[2] - pts[i - 1]![2]) > 0.01);
}

/** Total length of a polyline route. */
export function routeLength(route: readonly Vec3[]): number {
  let l = 0;
  for (let i = 1; i < route.length; i++) l += Math.hypot(route[i]![0] - route[i - 1]![0], route[i]![2] - route[i - 1]![2]);
  return l;
}

/** Position at distance `s` along the route (clamped), heading of that segment and whether the end was reached. */
export function sampleRoute(route: readonly Vec3[], s: number): { pos: Vec3; heading: number; done: boolean } {
  let left = Math.max(0, s);
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]!;
    const b = route[i]!;
    const seg = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const last = i === route.length - 1;
    if (left <= seg || last) {
      const t = seg > 0 ? Math.min(1, left / seg) : 1;
      return {
        pos: [a[0] + (b[0] - a[0]) * t, 0, a[2] + (b[2] - a[2]) * t],
        heading: seg > 0 ? headingTo(a, b) : 0,
        done: last && left >= seg,
      };
    }
    left -= seg;
  }
  const end = route[route.length - 1] ?? [0, 0, 0];
  return { pos: [end[0], 0, end[2]], heading: 0, done: true };
}

/* ------------------------------------------------------------------ helpers */

const TOOL_COLORS: Record<string, string> = {
  'claude-code': '#d97757', cursor: '#3a3a48', codex: '#10a37f', gemini: '#4285f4', 'gemini-cli': '#4285f4',
  chatgpt: '#74aa9c', proxy: '#8e6cd8', sdk: '#e2b93b',
};

/** Colour per tool; unknown tools get a stable hue derived from the name. */
export function colorForTool(tool: string): string {
  return TOOL_COLORS[tool.toLowerCase()] ?? `hsl(${hash(tool.toLowerCase()) % 360}, 55%, 55%)`;
}

/** Keeps only the last path segment and truncates it. */
export function shortTarget(t: string | undefined, max = 24): string {
  if (!t) return '';
  const norm = t.replace(/\\/g, '/');
  const last = norm.split('/').filter(Boolean).pop() ?? norm;
  return last.length > max ? last.slice(0, max - 1) + '…' : last;
}
