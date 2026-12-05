import type { AgentEvent } from '@agent-city/spec';

/**
 * Loop guard (token focus): agents waste most tokens retrying the same failing command or re-reading the same
 * file. When that happens the next identical call is denied from PreToolUse with a reason the agent reads, so it
 * changes approach instead of spending another round. After a block the count restarts: the guard nudges, it
 * never locks an agent out of a file or command for good.
 */

export const FAIL_LIMIT = 3;
export const READ_LIMIT = 4;
export const WINDOW_MS = 15 * 60 * 1000;
const MAX_KEYS = 2000;

type Track = { fails: number[]; reads: number[] };

const norm = (s: string): string => s.replace(/\s+/g, ' ').trim().slice(0, 300);
const sig = (ev: AgentEvent): string | undefined => {
  const s = ev.step;
  if (!s?.action) return undefined;
  return `${ev.session.id}\u0000${ev.agent.id}\u0000${s.action}\u0000${norm(s.target ?? '')}`;
};
const isRead = (ev: AgentEvent): boolean => ev.step?.category === 'read' && !!ev.step.target;

export function createLoopGuard(now: () => number = Date.now) {
  const tracks = new Map<string, Track>();
  const recent = (xs: number[]): number[] => xs.filter((t) => now() - t <= WINDOW_MS);
  const get = (k: string): Track => {
    let t = tracks.get(k);
    if (!t) {
      if (tracks.size >= MAX_KEYS) tracks.delete(tracks.keys().next().value!);
      t = { fails: [], reads: [] };
      tracks.set(k, t);
    }
    return t;
  };

  return {
    /** Feed every stored local event. */
    onEvent(ev: AgentEvent): void {
      if (ev.kind !== 'step.end') return;
      const k = sig(ev);
      if (!k) return;
      const t = get(k);
      if (ev.step?.status === 'error') t.fails = [...recent(t.fails), now()];
      else if (ev.step?.status === 'ok') {
        t.fails = [];
        if (isRead(ev)) t.reads = [...recent(t.reads), now()];
      }
      // a write to a file makes reading it again legitimate
      if (ev.step?.category === 'write' && ev.step.target && ev.step.status === 'ok') {
        const rk = `${ev.session.id}\u0000${ev.agent.id}\u0000Read\u0000${norm(ev.step.target)}`;
        const r = tracks.get(rk);
        if (r) r.reads = [];
      }
    },

    /** For a PreToolUse event: a reason to deny it, or undefined. */
    check(ev: AgentEvent): string | undefined {
      const k = sig(ev);
      const t = k ? tracks.get(k) : undefined;
      if (!t) return undefined;
      const what = `${ev.step!.action}${ev.step!.target ? ` ${norm(ev.step!.target).slice(0, 80)}` : ''}`;
      if (recent(t.fails).length >= FAIL_LIMIT) {
        t.fails = [];
        return `AgentCity loop guard: "${what}" failed ${FAIL_LIMIT} times in a row. Do not retry it as is: read the last error, change the approach, or ask the user.`;
      }
      if (isRead(ev) && recent(t.reads).length >= READ_LIMIT) {
        t.reads = [];
        return `AgentCity loop guard: you already read "${what}" ${READ_LIMIT} times without changing it. Use what you read; read it again only if it changed.`;
      }
      return undefined;
    },
  };
}
