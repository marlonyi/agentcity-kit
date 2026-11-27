import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { isSecretPath, redactSecrets, type AgentEvent, type Checkpoint, type FileChange } from '@agentcity/spec';

/** Max bytes captured per snapshot (principle 6: capture must stay fast). */
export const MAX_SNAPSHOT_BYTES = 512 * 1024;
/** An open write older than this no longer blocks rewind (agent likely crashed before step.end). */
const OPEN_TTL_MS = 5 * 60_000;

export type StoredChange = FileChange & { sessionId: string; seq: number; stepId?: string };

export type Snapshotter = {
  readonly kind: 'sqlite' | 'memory';
  /** Call for every newly ingested event. Never throws. */
  onEvent(ev: AgentEvent, cwd: string | undefined): void;
  files(sessionId: string): FileChange[];
  changes(sessionId: string): StoredChange[];
  checkpoints(sessionId: string): Checkpoint[];
  /** Write steps of the session still waiting for their step.end (stale ones excluded). */
  openCount(sessionId: string): number;
  /** Drops the snapshot of a write that did not happen (denied in pre-tool). */
  discard(eventId: string): void;
  close(): void;
};

type Db = {
  exec(sql: string): void;
  prepare(sql: string): { run(...a: unknown[]): unknown; all(...a: unknown[]): unknown[] };
  close(): void;
};

type Read = { content: string | null; exists: boolean; skipped?: FileChange['skipped'] };

/** True when rel (from path.relative) escapes its base. Handles both separators (Windows accepts '/'). */
const escapes = (rel: string): boolean =>
  rel === '..' || rel.startsWith('../') || rel.startsWith('..\\') || path.isAbsolute(rel);

const inside = (base: string, p: string): boolean => {
  const rel = path.relative(base, p);
  return rel === '' || !escapes(rel);
};

/** Nearest existing ancestor (or p itself), resolved through symlinks. */
function realExisting(p: string): string | null {
  let cur = p;
  for (;;) {
    try {
      return fs.realpathSync(cur);
    } catch {
      const up = path.dirname(cur);
      if (up === cur) return null;
      cur = up;
    }
  }
}

/** Resolves target against cwd; null when outside cwd, textually or through a symlinked directory. */
export function resolveInside(cwd: string, target: string): { abs: string; rel: string } | null {
  const root = path.resolve(cwd);
  const abs = path.resolve(root, target);
  const rel = path.relative(root, abs);
  if (!rel || escapes(rel)) return null;
  let realRoot: string | null = null;
  try {
    realRoot = fs.realpathSync(root);
  } catch {
    // cwd does not exist: textual check is all we can do (nothing to read or write there anyway)
  }
  if (realRoot) {
    const realParent = realExisting(path.dirname(abs));
    if (!realParent || !inside(realRoot, realParent)) return null;
  }
  return { abs, rel: rel.split(path.sep).join('/') };
}

/** True when p itself is a symbolic link (never followed for reads or writes). */
export function isSymlink(p: string): boolean {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

/** Small synchronous, bounded read. Never throws. */
export function readSnapshot(abs: string): Read {
  try {
    if (isSecretPath(abs)) return { content: null, exists: fs.existsSync(abs), skipped: 'secret' };
    if (isSymlink(abs)) return { content: null, exists: true, skipped: 'unreadable' };
    let st: fs.Stats;
    try {
      st = fs.statSync(abs);
    } catch {
      return { content: null, exists: false };
    }
    if (!st.isFile()) return { content: null, exists: true, skipped: 'unreadable' };
    if (st.size > MAX_SNAPSHOT_BYTES) return { content: null, exists: true, skipped: 'too-large' };
    const buf = fs.readFileSync(abs);
    if (buf.length > MAX_SNAPSHOT_BYTES) return { content: null, exists: true, skipped: 'too-large' };
    if (buf.includes(0)) return { content: null, exists: true, skipped: 'binary' };
    const text = buf.toString('utf8');
    if (redactSecrets(text) !== text) return { content: null, exists: true, skipped: 'secret' };
    return { content: text, exists: true };
  } catch {
    return { content: null, exists: true, skipped: 'unreadable' };
  }
}

const looksLikePath = (t: string): boolean => t.length > 0 && t.length < 1024 && !/[\r\n\0]/.test(t);
const stepId = (ev: AgentEvent): string | undefined => {
  const id = (ev.step as Record<string, unknown> | undefined)?.id;
  return typeof id === 'string' && id ? id : undefined;
};

function openDb(home: string): Db | null {
  try {
    const require = createRequire(import.meta.url);
    const Database = require('better-sqlite3') as new (file: string) => Db;
    const db = new Database(path.join(home, 'memory.db'));
    db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS file_changes (seq INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT UNIQUE NOT NULL,
        session_id TEXT NOT NULL, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS file_changes_session ON file_changes(session_id, seq);
    `);
    return db;
  } catch {
    return null;
  }
}

export function createSnapshotter(home: string, opts: { forceMemory?: boolean } = {}): Snapshotter {
  const db = opts.forceMemory ? null : openDb(home);
  const mem = new Map<string, StoredChange[]>(); // fallback + cache of loaded sessions
  const open: StoredChange[] = []; // changes waiting for their step.end
  let seq = 0;
  const ins = db?.prepare('INSERT OR REPLACE INTO file_changes (event_id, session_id, data) VALUES (?, ?, ?)');
  const del = db?.prepare('DELETE FROM file_changes WHERE event_id = ?');
  const openedAt = new WeakMap<StoredChange, number>();
  const sel = db?.prepare('SELECT data FROM file_changes WHERE session_id = ? ORDER BY seq');

  const persist = (c: StoredChange): void => {
    try {
      ins?.run(c.eventId, c.sessionId, JSON.stringify(c));
    } catch {
      // best effort; memory copy remains
    }
  };

  const changes = (sessionId: string): StoredChange[] => {
    if (db && sel && !mem.has(sessionId)) {
      try {
        const list = sel.all(sessionId).map((r) => JSON.parse((r as { data: string }).data) as StoredChange);
        for (const c of list) seq = Math.max(seq, c.seq);
        mem.set(sessionId, list);
      } catch {
        mem.set(sessionId, []);
      }
    }
    return mem.get(sessionId) ?? [];
  };

  const onStart = (ev: AgentEvent, cwd: string | undefined): void => {
    const target = ev.step?.target;
    if (!target || !looksLikePath(target)) return;
    const list = changes(ev.session.id);
    if (list.some((c) => c.eventId === ev.id)) return;
    const inside = cwd ? resolveInside(cwd, target) : null;
    const base = { sessionId: ev.session.id, seq: ++seq, eventId: ev.id, ts: ev.ts, action: ev.step?.action ?? 'write', agentId: ev.agent.id };
    const sid = stepId(ev);
    let c: StoredChange;
    if (!inside) {
      c = { ...base, path: target, before: null, after: null, created: false, deleted: false, skipped: 'outside-cwd' };
    } else {
      const r = readSnapshot(inside.abs);
      c = { ...base, path: inside.rel, before: r.content, after: null, created: !r.exists, deleted: false, ...(r.skipped ? { skipped: r.skipped } : {}) };
    }
    if (sid) c.stepId = sid;
    list.push(c);
    mem.set(ev.session.id, list);
    persist(c);
    if (c.skipped !== 'outside-cwd') {
      open.push(c);
      openedAt.set(c, Date.now());
    }
    if (open.length > 500) open.splice(0, open.length - 500);
  };

  const onEnd = (ev: AgentEvent, cwd: string | undefined): void => {
    const sid = stepId(ev);
    const target = ev.step?.target;
    const rel = cwd && target ? resolveInside(cwd, target)?.rel : undefined;
    let i = -1;
    for (let k = open.length - 1; k >= 0; k--) {
      const c = open[k]!;
      if (c.sessionId !== ev.session.id) continue;
      if (sid ? c.stepId === sid : c.agentId === ev.agent.id && rel !== undefined && c.path === rel) {
        i = k;
        break;
      }
    }
    if (i < 0) return;
    const c = open.splice(i, 1)[0]!;
    if (!cwd) return;
    const inside = resolveInside(cwd, c.path);
    if (!inside) return;
    const r = readSnapshot(inside.abs);
    c.deleted = !r.exists;
    c.after = c.skipped ? null : r.content;
    if (r.skipped && !c.skipped) {
      c.skipped = r.skipped;
      c.before = null;
      c.after = null;
    }
    persist(c);
  };

  return {
    kind: db ? 'sqlite' : 'memory',
    onEvent(ev, cwd) {
      try {
        if (ev.kind === 'step.start' && ev.step?.category === 'write') onStart(ev, cwd);
        else if (ev.kind === 'step.end' && ev.step) onEnd(ev, cwd);
      } catch {
        // capture must never break ingestion (principle 6)
      }
    },
    changes,
    files: (id) => changes(id).map(({ sessionId: _s, seq: _q, stepId: _i, ...fc }) => fc),
    checkpoints(id) {
      const list = changes(id);
      const out: Checkpoint[] = [];
      list.forEach((c, i) => {
        if (c.skipped || (c.before === null && !c.created)) return;
        const files = [...new Set(list.slice(i).map((x) => x.path))];
        out.push({ id: c.eventId, eventId: c.eventId, ts: c.ts, label: `Before ${c.action} ${c.path}`, labelKey: 'checkpoint.before', labelParams: { action: c.action, path: c.path }, files });
      });
      return out;
    },
    openCount(id) {
      const now = Date.now();
      return open.filter((c) => c.sessionId === id && now - (openedAt.get(c) ?? now) < OPEN_TTL_MS).length;
    },
    discard(eventId) {
      try {
        const k = open.findIndex((c) => c.eventId === eventId);
        if (k >= 0) open.splice(k, 1);
        for (const list of mem.values()) {
          const i = list.findIndex((c) => c.eventId === eventId);
          if (i < 0) continue;
          list.splice(i, 1);
          del?.run(eventId);
          return;
        }
      } catch {
        // best effort
      }
    },
    close() {
      try {
        db?.close();
      } catch {
        // ignore
      }
    },
  };
}
