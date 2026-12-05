import type http from 'node:http';
import { parseEvent, type AgentEvent } from '@agent-city/spec';
import { toTeamEvent } from '@agent-city/engine';

/**
 * In-memory team hub. Engines POST their (already reduced) events; the hub reduces them AGAIN, tags them
 * with the sender's server-assigned handle and streams them to every OTHER connected member.
 * Nothing is written to disk; a small per-member backlog lets late joiners see what is going on.
 */
export type TeamMessage = { handle: string; event: AgentEvent };
export type Hub = ReturnType<typeof createHub>;

const BACKLOG_PER_MEMBER = 100;
/** Most members with a backlog kept in memory (least recently active dropped first). */
const MAX_BACKLOG_MEMBERS = 500;
/** A reduced event is well under 1 KB; anything bigger after reduction is not kept or relayed. */
const MAX_EVENT_BYTES = 8 * 1024;
const MAX_BUFFERED = 1024 * 1024;
const HEARTBEAT_MS = 15_000;
export const MAX_LISTENERS_PER_USER = 3;
/** Kept below the server's maxConnections so sign-in and administration always have room. */
export const MAX_LISTENERS = 400;

type Listener = { res: http.ServerResponse; userId: string; tokenId: string };

export function createHub() {
  const backlog = new Map<string, TeamMessage[]>(); // by handle
  const listeners = new Set<Listener>();

  const write = (l: Listener, chunk: string): void => {
    if (l.res.writableLength > MAX_BUFFERED) { drop(l); return; } // slow reader
    l.res.write(chunk);
  };
  // destroy, not end: a slow or revoked reader must not keep the socket nor receive what is still buffered
  const drop = (l: Listener): void => {
    listeners.delete(l);
    l.res.destroy();
  };
  const heartbeat = setInterval(() => { for (const l of listeners) write(l, ': ping\n\n'); }, HEARTBEAT_MS);
  heartbeat.unref();

  return {
    /**
     * Validates and re-reduces events from one member. Local-only rules apply: no `peer` field and no
     * `peer:` ids (those belong to the receiving side). Returns how many were accepted.
     */
    publish(from: { userId: string; handle: string }, raw: unknown[]): number {
      let accepted = 0;
      for (const r of raw) {
        const p = parseEvent(r);
        if (!p.ok || p.event.peer || p.event.session.id.startsWith('peer:') || p.event.agent.id.startsWith('peer:')) continue;
        const msg: TeamMessage = { handle: from.handle, event: toTeamEvent(p.event) };
        const chunk = `data: ${JSON.stringify(msg)}\n\n`;
        if (chunk.length > MAX_EVENT_BYTES) continue;
        const list = backlog.get(from.handle) ?? [];
        backlog.delete(from.handle); // re-insert: Map order = least recently active first
        list.push(msg);
        if (list.length > BACKLOG_PER_MEMBER) list.splice(0, list.length - BACKLOG_PER_MEMBER);
        backlog.set(from.handle, list);
        while (backlog.size > MAX_BACKLOG_MEMBERS) backlog.delete(backlog.keys().next().value as string);
        for (const l of listeners) if (l.userId !== from.userId) write(l, chunk); // never echo to the sender
        accepted++;
      }
      return accepted;
    },

    /** Opens an SSE stream for one member: the others' backlog first, then live events. */
    subscribe(res: http.ServerResponse, who: { userId: string; tokenId: string; handle: string }): boolean {
      const mine = [...listeners].filter((l) => l.userId === who.userId).length;
      if (mine >= MAX_LISTENERS_PER_USER || listeners.size >= MAX_LISTENERS) return false;
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive',
        'x-accel-buffering': 'no', // nginx: deliver events live, do not buffer the stream
      });
      const l: Listener = { res, userId: who.userId, tokenId: who.tokenId };
      listeners.add(l);
      write(l, `event: hello\ndata: ${JSON.stringify({ handle: who.handle })}\n\n`);
      for (const [handle, list] of backlog) {
        if (handle === who.handle) continue;
        for (const m of list) {
          if (!listeners.has(l)) return true; // dropped as a slow reader while catching up
          write(l, `data: ${JSON.stringify(m)}\n\n`);
        }
      }
      res.on('close', () => listeners.delete(l));
      return true;
    },

    /** Cuts every stream of a deactivated person, or of one revoked device token. */
    kickUser(userId: string): void { for (const l of [...listeners]) if (l.userId === userId) drop(l); },
    kickToken(tokenId: string): void { for (const l of [...listeners]) if (l.tokenId === tokenId) drop(l); },
    /** Forgets a person's backlog (deactivated: their activity should not linger). */
    forget(handle: string): void { backlog.delete(handle); },

    online(): string[] { return [...new Set([...listeners].map((l) => l.userId))]; },
    close(): void {
      clearInterval(heartbeat);
      for (const l of [...listeners]) { listeners.delete(l); l.res.end(); }
    },
  };
}
