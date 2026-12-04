import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import type { RetroWorldProps, WorldAgent, WorldTimeOfDay } from './types.js';
import { TILE, findPath, layoutSpots, type Cell, type Facing } from './map.js';
import { PALETTES, drawCharacter, drawEmote, lookFor, type Emote, type Look, type Palette } from './sprites.js';
import { WORLD_H, WORLD_W, drawTown } from './render.js';
import { agentName, bubbleText, consoleLine, dialogueText, messages } from './i18n.js';
import { holdActivity, nextExpiry, type Held } from './hold.js';

const BOX_H = 64; // console box height in world pixels (title + 3 terminal lines)
const SPEED = 5; // tiles per second
const TYPE_CPS = 40;
const MAX_AGENTS = 64;

type Mover = { x: number; y: number; path: Cell[]; goal: string; face: Facing; look: Look; walked: number };

/** Agent ids are only unique per session: key by session + id, keep a map back to the public id. */
export function worldAgents(agents: readonly WorldAgent[]): { list: WorldAgent[]; orig: Map<string, string> } {
  const orig = new Map<string, string>();
  const list: WorldAgent[] = [];
  for (const a of agents.slice(0, MAX_AGENTS)) {
    const id = a.sessionId ? `${a.sessionId}/${a.id}` : a.id;
    if (orig.has(id)) continue;
    orig.set(id, a.id);
    list.push({ ...a, id });
  }
  return { list, orig };
}

export function emoteFor(a: Pick<WorldAgent, 'status' | 'lastStatus'>): Emote | undefined {
  if (a.status === 'waiting') return 'alert';
  if (a.status === 'error') return 'error';
  if (a.status === 'blocked') return 'blocked';
  if (a.status === 'idle' && a.lastStatus === 'ok') return 'happy';
  return undefined;
}

export function isNight(mode: WorldTimeOfDay | undefined, hour: number): boolean {
  if (mode === 'night') return true;
  if (mode === 'day') return false;
  return hour >= 20 || hour < 6;
}

function useReducedMotion(): boolean {
  const [r, setR] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setR(mq.matches);
    const on = (e: MediaQueryListEvent) => setR(e.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return r;
}

const hidden: CSSProperties = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' };

/** Word-wraps `text` into at most `lines` lines of `cols` characters. */
export function wrap(text: string, cols: number, lines = 2): string[] {
  const out: string[] = [];
  let cur = '';
  for (const word of text.split(/\s+/)) {
    const w = word.length > cols ? `${word.slice(0, cols - 1)}…` : word;
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= cols) cur += ` ${w}`;
    else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  if (out.length > lines) { out.length = lines; out[lines - 1] = `${out[lines - 1]!.slice(0, cols - 1)}…`; }
  return out;
}

/**
 * Retro handheld-style town: a top-down tile map where every agent is a little character that walks to the house of
 * what it is doing, queues at the control centre when it needs approval and rests at the plaza when idle.
 */
export function RetroWorld({ agents, pendingApprovals = 0, lang, onSelectAgent, selectedAgentId, focusAgentId, timeOfDay }: RetroWorldProps) {
  const m = messages(lang);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const held = useRef(new Map<string, Held>());
  const [tick, setTick] = useState(0);
  const { list, orig } = useMemo(() => {
    const w = worldAgents(agents);
    return { list: holdActivity(held.current, w.list, Date.now()), orig: w.orig };
    // tick: re-evaluate when a hold expires
  }, [agents, tick]);
  useEffect(() => {
    const at = nextExpiry(held.current, Date.now());
    if (at === undefined) return undefined;
    const t = setTimeout(() => setTick((n) => n + 1), at - Date.now() + 20);
    return () => clearTimeout(t);
  }, [list]);
  const spots = useMemo(() => layoutSpots(list), [list]);
  const movers = useRef(new Map<string, Mover>());
  const [scale, setScale] = useState(2);

  const chosen = useMemo(() => {
    // a selection from another session (switching to focus mode) must not hide the focused agent
    const find = (id: string | undefined) => (id ? list.find((a) => orig.get(a.id) === id) : undefined);
    // nobody picked: follow whoever is working, so the console always shows something live
    return find(selectedAgentId) ?? find(focusAgentId) ?? list.find((a) => a.status !== 'idle');
  }, [list, orig, selectedAgentId, focusAgentId]);

  // title line (typed) + the agent's last tool calls, like its terminal
  const dialogue = useMemo(() => {
    if (chosen) return `${agentName(chosen, lang)} — ${dialogueText(chosen, lang)}`;
    if (pendingApprovals > 0) return `${m.tower}: ${m.pending(pendingApprovals)}`;
    return m.summary(list.length);
  }, [chosen, pendingApprovals, list.length, lang, m]);
  const consoleLines = useMemo(() => (chosen?.recent ?? []).slice(-3).map((x) => consoleLine(x)), [chosen]);

  // live values read by the animation loop without restarting it
  const live = useRef({ list, spots, dialogue, consoleLines, dialogueAt: 0, chosenId: chosen?.id, pending: pendingApprovals, reduced, timeOfDay });
  useEffect(() => {
    const prev = live.current.dialogue;
    live.current = {
      ...live.current, list, spots, dialogue, consoleLines, chosenId: chosen?.id, pending: pendingApprovals, reduced, timeOfDay,
      dialogueAt: prev === dialogue ? live.current.dialogueAt : performance.now(),
    };
  }, [list, spots, dialogue, consoleLines, chosen?.id, pendingApprovals, reduced, timeOfDay]);

  // whole-number scaling to fit the container
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => {
      if (!e) return;
      // fill the panel: quarter steps keep pixels nearly even while using the space
      const fit = Math.min(e.contentRect.width / WORLD_W, e.contentRect.height / (WORLD_H + BOX_H));
      const s = Math.max(1, Math.floor(fit * 4) / 4);
      setScale(s);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return undefined;
    const buf = document.createElement('canvas');
    buf.width = WORLD_W; buf.height = WORLD_H;
    const bctx = buf.getContext('2d');
    if (!bctx) return undefined;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const px = scale * dpr;
    canvas.width = WORLD_W * px; canvas.height = (WORLD_H + BOX_H) * px;
    let raf = 0;
    let last = performance.now();

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      if (dt < 1 / 40) return; // ~30 fps is plenty for pixel art
      last = now;
      const L = live.current;
      const pal: Palette = isNight(L.timeOfDay, new Date().getHours()) ? PALETTES.night : PALETTES.day;
      const still = L.reduced ? 0 : now; // reduced motion: no water, flowers, fountain or blinking
      drawTown(bctx, pal, still, L.pending);

      // move agents tile by tile along the roads
      const seen = new Set<string>();
      for (const a of L.list) {
        seen.add(a.id);
        const spot = L.spots.get(a.id);
        if (!spot) continue;
        const goal = `${spot.cell[0]},${spot.cell[1]}`;
        let mv = movers.current.get(a.id);
        if (!mv) {
          mv = { x: spot.cell[0], y: spot.cell[1], path: [], goal, face: spot.face, look: lookFor(a.tool, a.peer), walked: 0 };
          movers.current.set(a.id, mv);
        }
        if (mv.goal !== goal) {
          mv.goal = goal;
          mv.path = L.reduced ? [] : findPath([Math.round(mv.x), Math.round(mv.y)], spot.cell).slice(1);
          if (L.reduced) { mv.x = spot.cell[0]; mv.y = spot.cell[1]; }
        }
        let budget = SPEED * dt;
        while (budget > 0 && mv.path.length) {
          const [tc, tr] = mv.path[0]!;
          const dx = tc - mv.x; const dy = tr - mv.y;
          const d = Math.abs(dx) + Math.abs(dy);
          if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) mv.face = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
          const stepLen = Math.min(budget, d);
          if (d > 0) { mv.x += (dx / d) * stepLen; mv.y += (dy / d) * stepLen; }
          mv.walked += stepLen;
          budget -= stepLen;
          if (d - stepLen < 1e-3) { mv.x = tc; mv.y = tr; mv.path.shift(); }
          if (stepLen === 0) break;
        }
        if (!mv.path.length) mv.face = spot.face;
      }
      for (const id of movers.current.keys()) if (!seen.has(id)) movers.current.delete(id);

      // draw characters back to front
      const order = L.list.filter((a) => movers.current.has(a.id)).sort((p, q) => movers.current.get(p.id)!.y - movers.current.get(q.id)!.y);
      for (const a of order) {
        const mv = movers.current.get(a.id)!;
        const walking = mv.path.length > 0;
        const step = (walking ? (Math.floor(mv.walked * 2) % 2) + 1 : 0) as 0 | 1 | 2;
        const bob = !walking && a.status === 'working' && !L.reduced && Math.floor(now / 350 + mv.x) % 2 === 0 ? 1 : 0;
        const sx = Math.round(mv.x * TILE) - 4; const sy = Math.round(mv.y * TILE) - 8 - bob;
        drawCharacter(bctx, sx, sy, mv.face, step, mv.look, pal);
        // working/waiting/blocked agents get a text bubble (drawn later, sharp); the pixel emote is for the rest
        const e = a.status === 'idle' ? emoteFor(a) : undefined;
        if (e) drawEmote(bctx, sx + 3, sy - 13, e, pal);
        if (a.id === L.chosenId) {
          const by = sy - (e ? 22 : 8) - (L.reduced ? 0 : Math.floor(now / 250) % 2);
          bctx.fillStyle = pal[3];
          bctx.fillRect(sx + 5, by, 6, 1); bctx.fillRect(sx + 6, by + 1, 4, 1); bctx.fillRect(sx + 7, by + 2, 2, 1);
        }
      }

      // compose at screen resolution
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = pal[3];
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(buf, 0, 0, WORLD_W * px, WORLD_H * px);

      // names above characters (all when few, otherwise only the chosen one)
      const fs = Math.max(10, Math.round(4.5 * px));
      ctx.font = `bold ${fs}px "Courier New", ui-monospace, monospace`;
      ctx.textAlign = 'center';
      // chosen agent first so its tag always wins; others step down or hide when tags would overlap
      const placed: { x: number; y: number; w: number; h: number }[] = [];
      const tagged = [...order].sort((p, q) => Number(q.id === L.chosenId) - Number(p.id === L.chosenId));
      for (const a of tagged) {
        if (order.length > 12 && a.id !== L.chosenId) continue;
        const mv = movers.current.get(a.id)!;
        const full = agentName(a, lang);
        const label = full.length > 22 ? `${full.slice(0, 21)}…` : full;
        const w = ctx.measureText(label).width + 6; const h = fs + 4;
        const cx = (mv.x * TILE + 4) * px;
        let top = (mv.y * TILE + 8) * px + 2;
        const clash = (y: number) => placed.some((r) => cx - w / 2 < r.x + r.w && cx + w / 2 > r.x && y < r.y + r.h && y + h > r.y);
        let tries = 0;
        while (clash(top) && tries < 3) { top += h; tries++; }
        if (clash(top)) continue;
        placed.push({ x: cx - w / 2, y: top, w, h });
        ctx.fillStyle = a.id === L.chosenId ? pal[0] : pal[3]; ctx.fillRect(cx - w / 2, top, w, h);
        ctx.fillStyle = a.id === L.chosenId ? pal[3] : pal[0]; ctx.fillText(label, cx, top + fs);
      }

      // speech bubbles: what each agent is doing right now, terminal style
      const bfs = Math.max(10, Math.round(4.5 * px));
      ctx.font = `bold ${bfs}px "Courier New", ui-monospace, monospace`;
      const bubbles = [...order].sort((p, q) => Number(q.id === L.chosenId) - Number(p.id === L.chosenId));
      for (const a of bubbles) {
        const text = bubbleText(a, lang);
        if (!text) continue;
        const mv = movers.current.get(a.id)!;
        const w = ctx.measureText(text).width + 10; const h = bfs + 8;
        const cx = (mv.x * TILE + 4) * px;
        let top = (mv.y * TILE - 10) * px - h;
        const clash = (y: number) => placed.some((q) => cx - w / 2 < q.x + q.w && cx + w / 2 > q.x && y < q.y + q.h && y + h > q.y);
        let tries = 0;
        while (clash(top) && tries < 4) { top -= h + 2; tries++; }
        if (clash(top) && a.id !== L.chosenId) continue;
        placed.push({ x: cx - w / 2, y: top, w, h });
        const loud = a.status === 'waiting' || a.status === 'error' || a.status === 'blocked';
        ctx.fillStyle = pal[3]; ctx.fillRect(cx - w / 2 - 1, top - 1, w + 2, h + 2);
        ctx.fillStyle = loud ? pal[3] : pal[0]; ctx.fillRect(cx - w / 2 + 1, top + 1, w - 2, h - 2);
        // tail pointing at the head
        ctx.fillStyle = pal[3]; ctx.beginPath(); ctx.moveTo(cx - 3 * px, top + h); ctx.lineTo(cx + 3 * px, top + h); ctx.lineTo(cx, top + h + 3 * px); ctx.closePath(); ctx.fill();
        ctx.fillStyle = loud ? pal[0] : pal[3]; ctx.textAlign = 'center'; ctx.fillText(text, cx, top + bfs + 3);
      }

      // console box: typed title line + the chosen agent's last tool calls
      const bx = 2 * px; const by = (WORLD_H + 2) * px; const bw = (WORLD_W - 4) * px; const bh = (BOX_H - 4) * px;
      ctx.fillStyle = pal[0]; ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = pal[3]; ctx.lineWidth = Math.max(2, px);
      ctx.strokeRect(bx + px, by + px, bw - 2 * px, bh - 2 * px);
      ctx.strokeRect(bx + 3 * px, by + 3 * px, bw - 6 * px, bh - 6 * px);
      const tfs = Math.round(7 * px);
      ctx.font = `bold ${tfs}px "Courier New", ui-monospace, monospace`;
      ctx.textAlign = 'left';
      ctx.fillStyle = pal[3];
      const cols = Math.max(10, Math.floor((bw - 16 * px) / ctx.measureText('M').width));
      const shown = L.reduced ? L.dialogue : L.dialogue.slice(0, Math.floor(((now - L.dialogueAt) / 1000) * TYPE_CPS));
      const title = wrap(shown, cols, L.consoleLines.length ? 1 : 3);
      const lines = [...title, ...(shown.length >= L.dialogue.length ? L.consoleLines : [])];
      lines.forEach((line, i) => {
        ctx.fillStyle = i < title.length ? pal[3] : pal[2];
        ctx.fillText(line.length > cols ? `${line.slice(0, cols - 1)}…` : line, bx + 8 * px, by + 8 * px + tfs * (i + 0.85) * 1.2);
      });
      ctx.fillStyle = pal[3];
      if (shown.length >= L.dialogue.length && (L.reduced || Math.floor(now / 450) % 2 === 0)) {
        const ax = bx + bw - 14 * px; const ay = by + bh - 12 * px;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + 6 * px, ay); ctx.lineTo(ax + 3 * px, ay + 4 * px); ctx.closePath(); ctx.fill();
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [scale, lang]);

  const onClick = (ev: MouseEvent<HTMLCanvasElement>) => {
    if (!onSelectAgent) return;
    const r = ev.currentTarget.getBoundingClientRect();
    const wx = ((ev.clientX - r.left) / r.width) * WORLD_W;
    const wy = ((ev.clientY - r.top) / r.height) * (WORLD_H + BOX_H);
    let best: { id: string; d: number } | undefined;
    for (const a of list) {
      const mv = movers.current.get(a.id);
      if (!mv) continue;
      const cx = mv.x * TILE + 4; const cy = mv.y * TILE;
      const d = Math.hypot(wx - cx, wy - cy);
      if (d < 12 && (!best || d < best.d)) best = { id: a.id, d };
    }
    if (best) onSelectAgent(orig.get(best.id) ?? best.id);
  };

  return (
    <div ref={wrapRef} style={{ position: 'relative', width: '100%', height: '100%', display: 'grid', placeItems: 'center', background: '#081820' }}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={m.ariaLabel}
        onClick={onClick}
        style={{ width: WORLD_W * scale, height: (WORLD_H + BOX_H) * scale, imageRendering: 'pixelated', cursor: onSelectAgent ? 'pointer' : 'default' }}
      />
      <div aria-live="polite" style={hidden}>{dialogue}</div>
      <ul aria-label={m.agentList} style={hidden}>
        {list.map((a) => (
          <li key={a.id}>
            <button type="button" aria-pressed={a.id === chosen?.id} onClick={() => onSelectAgent?.(orig.get(a.id) ?? a.id)}>
              {`${agentName(a, lang)} — ${m.status[a.status]}`}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
