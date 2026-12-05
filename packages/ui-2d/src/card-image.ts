import { STEP_CATEGORIES, redactSecrets } from '@agent-city/spec';
import { builtWithLine, formatDuration, formatUsd, t, type Lang, type SessionCard } from '@agent-city/ui-core';

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

/** Subset of CanvasRenderingContext2D we use (keeps it testable with a fake). */
export type Ctx2D = Pick<CanvasRenderingContext2D, 'fillRect' | 'fillText' | 'strokeRect' | 'measureText'> & {
  fillStyle: CanvasRenderingContext2D['fillStyle'];
  strokeStyle: CanvasRenderingContext2D['strokeStyle'];
  font: string;
  lineWidth: number;
};

const C = { bg: '#0d1117', panel: '#161b22', line: '#30363d', fg: '#e6edf3', muted: '#9da7b3', ok: '#3fb950', err: '#ff7b72', accent: '#58a6ff', warn: '#e3b341' };
const FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';

function clip(ctx: Ctx2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1);
  return `${s}…`;
}

/** Draws the share card (1200x630, OG-image size) with our own 2D canvas code; no external services. */
export function drawSessionCard(ctx: Ctx2D, card: SessionCard, lang: Lang): void {
  const tr = (k: string, v?: Record<string, string | number>) => t(k, lang, v);
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  ctx.fillStyle = C.panel;
  ctx.fillRect(32, 32, CARD_WIDTH - 64, CARD_HEIGHT - 64);
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 2;
  ctx.strokeRect(32, 32, CARD_WIDTH - 64, CARD_HEIGHT - 64);

  ctx.fillStyle = C.muted;
  ctx.font = `600 20px ${FONT}`;
  ctx.fillText(`AgentCity · ${tr('card.title').toUpperCase()}`, 64, 80);
  ctx.fillStyle = C.fg;
  ctx.font = `700 40px ${FONT}`;
  ctx.fillText(clip(ctx, card.project ?? card.sessionId, CARD_WIDTH - 128), 64, 130);
  ctx.fillStyle = C.muted;
  ctx.font = `20px ${FONT}`;
  ctx.fillText(clip(ctx, `${card.tool} · ${card.agents.length} agents · ${card.sessionId}`, CARD_WIDTH - 128), 64, 162);

  const stats: [string, string, string][] = [
    [tr('card.duration'), formatDuration(card.durationMs), C.fg],
    [tr('card.steps'), String(card.totalSteps), C.accent],
    [tr('card.errors'), String(card.errors), card.errors ? C.err : C.ok],
    [tr('card.cost'), card.costUsd === undefined ? tr('card.noCost') : formatUsd(card.costUsd), C.fg],
    [tr('card.approvals'), `${card.approvals.allow} / ${card.approvals.deny}`, C.warn],
    [tr('card.lessons'), `${card.lessonsWritten.length} / ${card.lessonsRecalled.length}`, C.ok],
  ];
  const colW = (CARD_WIDTH - 128) / stats.length;
  stats.forEach(([label, value, color], i) => {
    const x = 64 + i * colW;
    ctx.fillStyle = C.muted;
    ctx.font = `16px ${FONT}`;
    ctx.fillText(clip(ctx, label, colW - 12), x, 214);
    ctx.fillStyle = color;
    ctx.font = `700 32px ${FONT}`;
    ctx.fillText(clip(ctx, value, colW - 12), x, 254);
  });

  // Steps per category as a stacked bar.
  const barX = 64, barY = 284, barW = CARD_WIDTH - 128, barH = 18;
  ctx.fillStyle = C.line;
  ctx.fillRect(barX, barY, barW, barH);
  const palette = ['#58a6ff', '#a5d6ff', '#d2a8ff', '#ffa657', '#3fb950', '#e3b341', '#79c0ff', '#8b949e'];
  let x = barX;
  STEP_CATEGORIES.forEach((c, i) => {
    const v = card.steps[c];
    if (!v || !card.totalSteps) return;
    const w = (v / card.totalSteps) * barW;
    ctx.fillStyle = palette[i % palette.length]!;
    ctx.fillRect(x, barY, w, barH);
    x += w;
  });
  ctx.font = `15px ${FONT}`;
  ctx.fillStyle = C.muted;
  ctx.fillText(clip(ctx, STEP_CATEGORIES.filter((c) => card.steps[c]).map((c) => `${tr(`cat.${c}`)} ${card.steps[c]}`).join(' · '), barW), barX, barY + 42);

  const list = (title: string, items: string[], x0: number, w: number) => {
    ctx.fillStyle = C.muted;
    ctx.font = `600 16px ${FONT}`;
    ctx.fillText(title, x0, 372);
    ctx.fillStyle = C.fg;
    ctx.font = `18px ${FONT}`;
    const shown = items.length ? items.slice(0, 5) : [tr('card.noFiles')];
    shown.forEach((s, i) => ctx.fillText(clip(ctx, `• ${redactSecrets(s)}`, w), x0, 402 + i * 28));
  };
  const half = (CARD_WIDTH - 128) / 2;
  list(tr('card.learned'), [...card.lessonsWritten, ...card.lessonsRecalled].map((l) => l.text), 64, half - 24);
  list(tr('card.files'), card.files, 64 + half, half - 24);

  ctx.fillStyle = C.ok;
  ctx.font = `600 18px ${FONT}`;
  ctx.fillText(clip(ctx, builtWithLine(card, lang), CARD_WIDTH - 128), 64, CARD_HEIGHT - 60);
}

/** Renders the card into an offscreen canvas and returns a PNG blob (null if canvas is unavailable). */
export async function sessionCardPng(card: SessionCard, lang: Lang, doc: Document = document): Promise<Blob | null> {
  const canvas = doc.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  let ctx: CanvasRenderingContext2D | null = null;
  try { ctx = canvas.getContext('2d'); } catch { ctx = null; }
  if (!ctx) return null;
  drawSessionCard(ctx, card, lang);
  return new Promise((resolve) => {
    try { canvas.toBlob((b) => resolve(b), 'image/png'); } catch { resolve(null); }
  });
}
