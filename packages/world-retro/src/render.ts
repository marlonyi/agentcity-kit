import { BUILDINGS, COLS, FOUNTAIN, MAP, ROWS, TILE, TOWER, hash, type Building } from './map.js';
import { SIGNS, blit, type Palette } from './sprites.js';

export const WORLD_W = COLS * TILE;
export const WORLD_H = ROWS * TILE;

const rect = (ctx: CanvasRenderingContext2D, c: string, x: number, y: number, w: number, h: number) => {
  ctx.fillStyle = c; ctx.fillRect(x, y, w, h);
};

function drawTile(ctx: CanvasRenderingContext2D, pal: Palette, col: number, row: number, t: number): void {
  const x = col * TILE; const y = row * TILE;
  const h = hash(`${col},${row}`);
  switch (MAP[row]![col]) {
    case 'path':
      rect(ctx, pal[0], x, y, 8, 8);
      if (h % 5 === 0) rect(ctx, pal[1], x + (h % 7), y + ((h >> 4) % 7), 1, 1);
      break;
    case 'tree':
      rect(ctx, pal[1], x, y, 8, 8);
      rect(ctx, pal[3], x + 1, y + 0, 6, 7); rect(ctx, pal[3], x, y + 1, 8, 5);
      rect(ctx, pal[2], x + 1, y + 1, 6, 5); rect(ctx, pal[1], x + 2, y + 2, 2, 1);
      rect(ctx, pal[3], x + 3, y + 7, 2, 1);
      break;
    case 'water': {
      rect(ctx, pal[2], x, y, 8, 8);
      const off = Math.floor(t / 400 + col) % 4;
      rect(ctx, pal[1], x + off, y + 2, 3, 1); rect(ctx, pal[1], x + ((off + 2) % 6), y + 6, 2, 1);
      break;
    }
    case 'flower': {
      rect(ctx, pal[1], x, y, 8, 8);
      const sway = Math.floor(t / 600 + h) % 2;
      for (const [fx, fy] of [[1, 1], [5, 4]] as const) {
        rect(ctx, pal[0], x + fx + sway, y + fy, 3, 1); rect(ctx, pal[0], x + fx + 1 + sway, y + fy - 1, 1, 3);
        rect(ctx, pal[3], x + fx + 1 + sway, y + fy, 1, 1);
      }
      break;
    }
    case 'tall':
      rect(ctx, pal[1], x, y, 8, 8);
      for (const bx of [0, 4]) {
        rect(ctx, pal[3], x + bx, y + 3, 1, 4); rect(ctx, pal[3], x + bx + 1, y + 1, 1, 6); rect(ctx, pal[3], x + bx + 2, y + 3, 1, 4);
        rect(ctx, pal[2], x + bx + 1, y + 7, 3, 1);
      }
      break;
    default: // grass and anything a building covers
      rect(ctx, pal[1], x, y, 8, 8);
      if (h % 3 === 0) { rect(ctx, pal[2], x + (h % 6), y + ((h >> 3) % 6), 1, 2); rect(ctx, pal[2], x + (h % 6) + 2, y + ((h >> 3) % 6) + 1, 1, 1); }
  }
}

function drawHouse(ctx: CanvasRenderingContext2D, pal: Palette, b: Building): void {
  const x = b.x * TILE; const y = b.y * TILE; const w = b.w * TILE; const h = b.h * TILE;
  const roofH = 14;
  // roof with tiles
  rect(ctx, pal[3], x - 1, y, w + 2, roofH + 1);
  rect(ctx, pal[2], x, y + 1, w, roofH - 1);
  for (let r = y + 3; r < y + roofH; r += 3) rect(ctx, pal[3], x + 1, r, w - 2, 1);
  rect(ctx, pal[1], x + 2, y + 1, w - 4, 1);
  // walls
  rect(ctx, pal[3], x, y + roofH, w, h - roofH);
  rect(ctx, pal[0], x + 1, y + roofH, w - 2, h - roofH - 1);
  // windows
  for (const wx of [x + 4, x + w - 10]) { rect(ctx, pal[3], wx, y + roofH + 3, 6, 5); rect(ctx, pal[1], wx + 1, y + roofH + 4, 4, 3); rect(ctx, pal[3], wx + 3, y + roofH + 4, 1, 3); }
  // door
  const dx = b.door[0] * TILE; const dy = b.door[1] * TILE;
  rect(ctx, pal[3], dx, dy - 1, 8, 9); rect(ctx, pal[2], dx + 1, dy, 6, 8); rect(ctx, pal[0], dx + 5, dy + 4, 1, 1);
  // sign on the roof
  const sx = x + Math.floor(w / 2) - 5; const sy = y + 2;
  rect(ctx, pal[3], sx, sy, 10, 10); rect(ctx, pal[0], sx + 1, sy + 1, 8, 8);
  blit(ctx, SIGNS[b.id], sx + 1, sy + 1, pal);
}

function drawTower(ctx: CanvasRenderingContext2D, pal: Palette, pending: number, t: number): void {
  const x = TOWER.x * TILE; const y = TOWER.y * TILE; const w = TOWER.w * TILE; const h = TOWER.h * TILE;
  rect(ctx, pal[3], x - 1, y, w + 2, h);
  rect(ctx, pal[2], x, y + 1, w, 15);
  for (let r = y + 4; r < y + 16; r += 4) rect(ctx, pal[3], x + 1, r, w - 2, 1);
  rect(ctx, pal[0], x + 1, y + 16, w - 2, h - 17);
  // antenna light
  const blink = pending > 0 && t > 0 && Math.floor(t / 300) % 2 === 0;
  rect(ctx, pal[3], x + w / 2 - 1, y - 6, 2, 6);
  rect(ctx, blink ? pal[0] : pal[3], x + w / 2 - 2, y - 9, 4, 4);
  // banner: "!" when approvals wait, a check otherwise
  const bx = x + w / 2 - 8; const by = y + 3;
  rect(ctx, pal[3], bx, by, 16, 10); rect(ctx, blink ? pal[3] : pal[0], bx + 1, by + 1, 14, 8);
  const ink = blink ? pal[0] : pal[3];
  if (pending > 0) { rect(ctx, ink, bx + 7, by + 2, 2, 4); rect(ctx, ink, bx + 7, by + 7, 2, 1); }
  else { rect(ctx, ink, bx + 4, by + 5, 2, 2); rect(ctx, ink, bx + 6, by + 6, 2, 1); rect(ctx, ink, bx + 8, by + 3, 2, 3); rect(ctx, ink, bx + 10, by + 2, 1, 2); }
  // windows and double door
  for (const wx of [x + 4, x + 14, x + w - 20, x + w - 10]) { rect(ctx, pal[3], wx, y + 20, 6, 6); rect(ctx, pal[1], wx + 1, y + 21, 4, 4); }
  const dx = TOWER.door[0] * TILE; const dy = TOWER.door[1] * TILE;
  rect(ctx, pal[3], dx, dy - 2, 16, 10); rect(ctx, pal[2], dx + 1, dy - 1, 6, 9); rect(ctx, pal[2], dx + 9, dy - 1, 6, 9);
}

function drawFountain(ctx: CanvasRenderingContext2D, pal: Palette, t: number): void {
  const x = FOUNTAIN.x * TILE; const y = FOUNTAIN.y * TILE;
  rect(ctx, pal[3], x, y + 2, 16, 13); rect(ctx, pal[1], x + 1, y + 3, 14, 11); rect(ctx, pal[2], x + 2, y + 5, 12, 8);
  rect(ctx, pal[3], x + 7, y - 2, 2, 9);
  const f = Math.floor(t / 250) % 2;
  rect(ctx, pal[0], x + 6 - f, y - 4, 1, 3); rect(ctx, pal[0], x + 9 + f, y - 4, 1, 3); rect(ctx, pal[0], x + 7, y - 5, 2, 1);
  rect(ctx, pal[0], x + 4 + f * 2, y + 8, 2, 1); rect(ctx, pal[0], x + 10 - f * 2, y + 10, 2, 1);
}

/** Paints the whole town (no agents) on a WORLD_W×WORLD_H context. */
export function drawTown(ctx: CanvasRenderingContext2D, pal: Palette, t: number, pending: number): void {
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) drawTile(ctx, pal, c, r, t);
  for (const b of BUILDINGS) drawHouse(ctx, pal, b);
  drawTower(ctx, pal, pending, t);
  drawFountain(ctx, pal, t);
}
