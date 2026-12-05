import type { StepCategory } from '@agent-city/spec';
import type { Facing } from './map.js';

/** Four-tone handheld palettes, lightest first. Original art; only the 4-shade constraint is borrowed from the era. */
export const PALETTES = {
  day: ['#e0f8d0', '#88c070', '#346856', '#081820'],
  night: ['#a6bfc0', '#5a7d86', '#24404c', '#050c14'],
} as const;
export type Palette = readonly [string, string, string, string];

export type Bitmap = readonly string[];

/**
 * Paints a bitmap: digits 0-3 are palette shades, `h` hat, `s` shirt (resolved by `alias`), anything else is
 * transparent. Rows are padded so slightly short rows never shift the art.
 */
export function blit(
  ctx: CanvasRenderingContext2D, art: Bitmap, x: number, y: number, pal: Palette,
  opts: { flip?: boolean; alias?: Record<string, number> } = {},
): void {
  const w = Math.max(...art.map((r) => r.length));
  for (let r = 0; r < art.length; r++) {
    const row = art[r]!;
    for (let c = 0; c < w; c++) {
      const ch = row[opts.flip ? w - 1 - c : c] ?? '.';
      const idx = ch >= '0' && ch <= '3' ? Number(ch) : opts.alias?.[ch];
      if (idx === undefined) continue;
      ctx.fillStyle = pal[idx]!;
      ctx.fillRect(x + c, y + r, 1, 1);
    }
  }
}

/* ------------------------------------------------------------------ characters (16×16) */

const HEAD_DOWN = [
  '................',
  '....33333333....',
  '...3hhhhhhhh3...',
  '...3hhhhhhhh3...',
  '..333333333333..',
  '...3000000003...',
  '...3030000303...',
  '...3000000003...',
  '....30033003....',
  '.....300003.....',
];
const HEAD_UP = [
  '................',
  '....33333333....',
  '...3hhhhhhhh3...',
  '...3hhhhhhhh3...',
  '..333333333333..',
  '...3222222223...',
  '...3222222223...',
  '...3222222223...',
  '....32222223....',
  '.....300003.....',
];
const HEAD_SIDE = [
  '................',
  '....33333333....',
  '...3hhhhhhhh3...',
  '...3hhhhhhhh3...',
  '...33333333333..',
  '...3200000003...',
  '...3200000303...',
  '...3200000003...',
  '....32000033....',
  '.....300003.....',
];
const BODY_FRONT = ['....3ssssss3....', '...30ssssss03...', '...30ssssss03...', '....33ssss33....'];
const BODY_SIDE = ['....3ssssss3....', '....3sssss03....', '....3sssss03....', '....33ssss3.....'];
const LEGS_FRONT: Bitmap[] = [
  ['....322..223....', '....333..333....'],
  ['....322..33.....', '....333.........'],
  ['.....33..223....', '.........333....'],
];
const LEGS_SIDE: Bitmap[] = [
  ['.....3223.......', '.....3333.......'],
  ['....322.223.....', '....333.333.....'],
  ['.....3223.......', '.....3333.......'],
];

export type Look = { hat: number; shirt: number };

/** Stable outfit per agent: hat and shirt shades vary with the tool, so agents of one tool look alike. */
export function lookFor(tool: string, peer?: string): Look {
  let h = 0;
  for (let i = 0; i < tool.length; i++) h = (h * 31 + tool.charCodeAt(i)) >>> 0;
  const hat = [2, 3, 1, 0][h % 4]!;
  const shirt = peer ? 0 : [1, 2, 1, 2][(h >> 3) % 4]!;
  return { hat, shirt };
}

/** Character sprite: `step` 0 standing, 1/2 alternate feet while walking. */
export function drawCharacter(
  ctx: CanvasRenderingContext2D, x: number, y: number, face: Facing, step: 0 | 1 | 2, look: Look, pal: Palette,
): void {
  const side = face === 'left' || face === 'right';
  const head = face === 'down' ? HEAD_DOWN : face === 'up' ? HEAD_UP : HEAD_SIDE;
  const art = [...head, ...(side ? BODY_SIDE : BODY_FRONT), ...(side ? LEGS_SIDE : LEGS_FRONT)[step]!];
  blit(ctx, art, x, y, pal, { flip: face === 'left', alias: { h: look.hat, s: look.shirt } });
}

/* ------------------------------------------------------------------ emotes (8×8, drawn in a bubble) */

export type Emote = 'alert' | 'error' | 'blocked' | 'happy' | 'busy';

const EMOTES: Record<Emote, Bitmap> = {
  alert: ['...33...', '...33...', '...33...', '...33...', '...33...', '........', '...33...', '...33...'],
  error: ['.3....3.', '..3..3..', '...33...', '...33...', '..3..3..', '.3....3.', '........', '........'],
  blocked: ['..3333..', '.3....3.', '3....3.3', '3...3..3', '3..3...3', '3.3....3', '.3....3.', '..3333..'],
  happy: ['....33..', '....3.3.', '....3..3', '....3...', '..333...', '.3333...', '.3333...', '..33....'],
  busy: ['........', '........', '........', '........', '........', '3..3..3.', '3..3..3.', '........'],
};

export function drawEmote(ctx: CanvasRenderingContext2D, x: number, y: number, e: Emote, pal: Palette): void {
  ctx.fillStyle = pal[3]; ctx.fillRect(x - 1, y - 1, 12, 12);
  ctx.fillStyle = pal[0]; ctx.fillRect(x, y, 10, 10);
  ctx.fillStyle = pal[3]; ctx.fillRect(x + 3, y + 11, 3, 1); ctx.fillRect(x + 4, y + 12, 1, 1);
  blit(ctx, EMOTES[e], x + 1, y + 1, pal);
}

/* ------------------------------------------------------------------ house signs (8×8) */

export const SIGNS: Record<StepCategory, Bitmap> = {
  search: ['.333....', '3...3...', '3...3...', '3...3...', '.333....', '....33..', '.....33.', '......33'],
  read: ['........', '33333333', '3..33..3', '3.3333.3', '3..33..3', '3.3333.3', '33333333', '........'],
  write: ['......33', '.....3.3', '....3.3.', '...3.3..', '..3.3...', '.333....', '.33.....', '3.......'],
  execute: ['...33...', '.3.33.3.', '..3333..', '3333.333', '333.3333', '..3333..', '.3.33.3.', '...33...'],
  test: ['..3333..', '...33...', '...33...', '..3..3..', '.3....3.', '3.3333.3', '33333333', '.333333.'],
  plan: ['33333333', '3..3...3', '3.33.3.3', '3...333.', '33.3...3', '3..3.3.3', '3..33..3', '33333333'],
  communicate: ['33333333', '33....33', '3.3..3.3', '3..33..3', '3......3', '3......3', '33333333', '........'],
  other: ['..3333..', '.3....3.', '......3.', '....33..', '...3....', '...3....', '........', '...3....'],
};
