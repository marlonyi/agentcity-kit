import type { StepCategory } from '@agent-city/spec';
import type { WorldAgent } from './types.js';

/** Town size in tiles (8×8 px each): 320×240 px, scaled up by whole numbers. */
export const COLS = 40;
export const ROWS = 30;
export const TILE = 8;

export type Tile = 'grass' | 'path' | 'tree' | 'water' | 'flower' | 'building' | 'tower' | 'fountain' | 'tall';
export type Cell = [number, number]; // [col, row]
export type StationId = StepCategory | 'plaza' | 'tower';

export const CATEGORIES: readonly StepCategory[] = [
  'search', 'read', 'write', 'execute', 'test', 'plan', 'communicate', 'other',
];

export type Building = { id: StepCategory; x: number; y: number; w: number; h: number; door: Cell };

const B_W = 5;
const B_H = 4;
const TOP_Y = 3;
const BOTTOM_Y = 21;
const XS = [4, 13, 22, 31];

/** Eight houses: four along the north road, four along the south road. Doors face south. */
export const BUILDINGS: readonly Building[] = CATEGORIES.map((id, i) => {
  const x = XS[i % 4]!;
  const y = i < 4 ? TOP_Y : BOTTOM_Y;
  return { id, x, y, w: B_W, h: B_H, door: [x + 2, y + B_H - 1] as Cell };
});

/** Control centre (approval gate) in the middle of town. */
export const TOWER = { x: 16, y: 10, w: 8, h: 5, door: [19, 14] as Cell };
export const FOUNTAIN = { x: 19, y: 18, w: 2, h: 2 };
const POND = { x: 30, y: 12, w: 6, h: 4 };

function buildMap(): Tile[][] {
  const m: Tile[][] = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, (): Tile => 'grass'));
  const fill = (x: number, y: number, w: number, h: number, t: Tile) => {
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) if (m[r]?.[c] !== undefined) m[r]![c] = t;
  };
  // forest border
  fill(0, 0, COLS, 2, 'tree'); fill(0, ROWS - 2, COLS, 2, 'tree');
  fill(0, 0, 2, ROWS, 'tree'); fill(COLS - 2, 0, 2, ROWS, 'tree');
  // roads: north, south, two avenues and the square
  fill(2, 8, COLS - 4, 2, 'path');
  fill(2, 26, COLS - 4, 1, 'path');
  fill(19, 8, 2, 18, 'path');
  fill(3, 8, 1, 19, 'path');
  fill(36, 8, 1, 19, 'path');
  fill(15, 15, 10, 6, 'path');
  for (const b of BUILDINGS) {
    fill(b.door[0], b.door[1] + 1, 1, b.y === TOP_Y ? 1 : 26 - (b.door[1] + 1), 'path');
  }
  // scenery
  fill(5, 12, 6, 3, 'flower');
  fill(7, 16, 5, 2, 'tall');
  fill(27, 17, 5, 2, 'tall');
  fill(POND.x, POND.y, POND.w, POND.h, 'water');
  for (const [c, r] of [[13, 12], [26, 11], [12, 17], [26, 14], [24, 2], [15, 2]] as Cell[]) fill(c, r, 1, 1, 'tree');
  // buildings last so nothing paints over them
  for (const b of BUILDINGS) fill(b.x, b.y, b.w, b.h, 'building');
  fill(TOWER.x, TOWER.y, TOWER.w, TOWER.h, 'tower');
  fill(FOUNTAIN.x, FOUNTAIN.y, FOUNTAIN.w, FOUNTAIN.h, 'fountain');
  return m;
}

export const MAP: readonly (readonly Tile[])[] = buildMap();

const BLOCKING: ReadonlySet<Tile> = new Set<Tile>(['tree', 'water', 'building', 'tower', 'fountain']);

export function tileAt(c: number, r: number): Tile {
  return MAP[r]?.[c] ?? 'tree';
}

export function isWalkable(c: number, r: number): boolean {
  return !BLOCKING.has(tileAt(c, r));
}

const key = (c: number, r: number) => r * COLS + c;

/**
 * Shortest 4-way path on the tile grid (BFS), including both ends. Prefers roads by exploring them first.
 * Total: unreachable or blocked targets return a straight jump `[from, to]`.
 */
export function findPath(from: Cell, to: Cell): Cell[] {
  if (from[0] === to[0] && from[1] === to[1]) return [from];
  if (!isWalkable(to[0], to[1])) return [from, to];
  const prev = new Int32Array(COLS * ROWS).fill(-1);
  const start = key(from[0], from[1]);
  prev[start] = start;
  let frontier: Cell[] = [from];
  const goal = key(to[0], to[1]);
  const dirs: Cell[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (frontier.length && prev[goal] === -1) {
    const next: Cell[] = [];
    const later: Cell[] = [];
    for (const [c, r] of frontier) {
      for (const [dc, dr] of dirs) {
        const nc = c + dc; const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS || !isWalkable(nc, nr)) continue;
        const k = key(nc, nr);
        if (prev[k] !== -1) continue;
        prev[k] = key(c, r);
        (tileAt(nc, nr) === 'path' ? next : later).push([nc, nr]);
      }
    }
    frontier = [...next, ...later];
  }
  if (prev[goal] === -1) return [from, to];
  const out: Cell[] = [];
  for (let k = goal; ; k = prev[k]!) {
    out.push([k % COLS, Math.floor(k / COLS)]);
    if (k === start) break;
  }
  return out.reverse();
}

export function stationForCategory(category: string | undefined | null): StepCategory {
  return typeof category === 'string' && (CATEGORIES as readonly string[]).includes(category) ? (category as StepCategory) : 'other';
}

/** Idle at the plaza, waiting in line at the control centre, otherwise at the house of its category. */
export function stationForAgent(a: Pick<WorldAgent, 'status' | 'category'>): StationId {
  if (a.status === 'idle') return 'plaza';
  if (a.status === 'waiting') return 'tower';
  return stationForCategory(a.category);
}

export type Facing = 'down' | 'up' | 'left' | 'right';
export type Spot = { cell: Cell; face: Facing };

/** Free tiles near `origin`, in a fixed spiral order, used to stand agents side by side. */
function spotsAround(origin: Cell, n: number): Cell[] {
  const out: Cell[] = [];
  // every other tile, so sprites (16 px wide) and their name tags do not overlap
  const offsets: Cell[] = [[0, 0], [-2, 0], [2, 0], [-1, 2], [1, 2], [-4, 0], [4, 0], [-3, 2], [3, 2]];
  for (let ring = 0; out.length < n && ring < 8; ring++) {
    for (const [dc, dr] of offsets) {
      const c = origin[0] + dc; const r = origin[1] + dr + ring * 4;
      if (isWalkable(c, r) && !out.some((p) => p[0] === c && p[1] === r)) out.push([c, r]);
      if (out.length >= n) break;
    }
  }
  while (out.length < n) out.push(out[out.length - 1] ?? origin); // crowded: stack on the last tile
  return out;
}

const PLAZA_SPOTS: readonly Cell[] = [[17, 20], [22, 20], [15, 18], [24, 18], [15, 20], [24, 20], [17, 18], [22, 18]];

function plazaRing(): Cell[] {
  const f = FOUNTAIN;
  const ring: Cell[] = [];
  for (let c = f.x - 1; c <= f.x + f.w; c++) ring.push([c, f.y - 1]);
  for (let r = f.y; r < f.y + f.h; r++) ring.push([f.x + f.w, r]);
  for (let c = f.x + f.w; c >= f.x - 1; c--) ring.push([c, f.y + f.h]);
  for (let r = f.y + f.h - 1; r >= f.y; r--) ring.push([f.x - 1, r]);
  return ring.filter(([c, r]) => isWalkable(c, r));
}

const faceTowards = (from: Cell, to: Cell): Facing => {
  const dc = to[0] - from[0]; const dr = to[1] - from[1];
  if (Math.abs(dc) > Math.abs(dr)) return dc > 0 ? 'right' : 'left';
  return dr < 0 ? 'up' : 'down';
};

/** Target tile and facing for every agent. Deterministic: same agents in the same order give the same spots. */
export function layoutSpots(agents: readonly WorldAgent[]): Map<string, Spot> {
  const groups = new Map<StationId, WorldAgent[]>();
  for (const a of agents) {
    const s = stationForAgent(a);
    const g = groups.get(s);
    if (g) g.push(a); else groups.set(s, [a]);
  }
  const out = new Map<string, Spot>();
  for (const [s, list] of groups) {
    if (s === 'plaza') {
      // idle agents spread over the lower half of the square, away from the approval queue
      const cells = [...PLAZA_SPOTS.filter(([c, r]) => isWalkable(c, r)), ...plazaRing()];
      const centre: Cell = [FOUNTAIN.x, FOUNTAIN.y];
      list.forEach((a, k) => {
        const cell = cells[k % cells.length]!;
        out.set(a.id, { cell, face: faceTowards(cell, centre) });
      });
    } else if (s === 'tower') {
      // one line along the front of the control centre, two tiles apart
      const front = TOWER.door[1] + 1;
      const line: Cell[] = [0, -2, 2, -4, 4].map((d) => [TOWER.door[0] + d, front] as Cell);
      const cells = list.length > line.length ? [...line, ...spotsAround([TOWER.door[0], front + 6], list.length - line.length)] : line;
      list.forEach((a, k) => out.set(a.id, { cell: cells[k]!, face: 'up' }));
    } else {
      const b = BUILDINGS.find((x) => x.id === s)!;
      const cells = spotsAround([b.door[0], b.door[1] + 1], list.length);
      list.forEach((a, k) => out.set(a.id, { cell: cells[k]!, face: 'up' }));
    }
  }
  return out;
}

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
