import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { AgentEvent, Lesson, SessionSummary } from '@agentcity/spec';

export type Store = {
  readonly kind: 'sqlite' | 'memory';
  /** Returns false if the event id already exists. */
  addEvent(ev: AgentEvent): boolean;
  sessionEvents(sessionId: string): AgentEvent[];
  recent(limit: number): AgentEvent[];
  upsertSession(s: SessionSummary): void;
  sessions(): SessionSummary[];
  addLesson(l: Lesson): void;
  updateLesson(l: Lesson): void;
  getLesson(id: string): Lesson | undefined;
  /** Hard delete. Returns false if the lesson did not exist. */
  deleteLesson(id: string): boolean;
  /** Every stored event in arrival order (audit log backfill). */
  allEvents(): AgentEvent[];
  searchLessons(q?: string, project?: string): Lesson[];
  close(): void;
};

type Db = {
  exec(sql: string): void;
  prepare(sql: string): { run(...a: unknown[]): { changes: number }; all(...a: unknown[]): unknown[]; get(...a: unknown[]): unknown };
  close(): void;
};

function safeName(id: string): string {
  return id.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 120) || '_';
}

function appendReplay(home: string, ev: AgentEvent): void {
  try {
    const dir = path.join(home, 'replays');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, `${safeName(ev.session.id)}.jsonl`), JSON.stringify(ev) + '\n');
  } catch {
    // replay files are best effort
  }
}

function lessonMatches(l: Lesson, q?: string, project?: string): boolean {
  if (project && l.project && l.project !== project) return false;
  if (!q) return true;
  const needle = q.toLowerCase();
  return l.text.toLowerCase().includes(needle) || l.tags.some((t) => t.toLowerCase().includes(needle));
}

const byScore = (a: Lesson, b: Lesson): number => b.score - a.score || b.uses - a.uses;

function openSqlite(home: string): Db | null {
  try {
    const require = createRequire(import.meta.url);
    const Database = require('better-sqlite3') as new (file: string) => Db;
    const db = new Database(path.join(home, 'memory.db'));
    db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL,
        session_id TEXT NOT NULL, ts TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS events_session ON events(session_id, seq);
      CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS lessons (id TEXT PRIMARY KEY, text TEXT NOT NULL, project TEXT, tags TEXT NOT NULL,
        score REAL NOT NULL, uses INTEGER NOT NULL, data TEXT NOT NULL);
    `);
    return db;
  } catch {
    return null;
  }
}

export function createStore(home: string, opts: { forceMemory?: boolean } = {}): Store {
  fs.mkdirSync(home, { recursive: true });
  const db = opts.forceMemory ? null : openSqlite(home);
  return db ? sqliteStore(home, db) : memoryStore(home);
}

function sqliteStore(home: string, db: Db): Store {
  const insEv = db.prepare('INSERT OR IGNORE INTO events (id, session_id, ts, kind, data) VALUES (?, ?, ?, ?, ?)');
  const selSess = db.prepare('SELECT data FROM events WHERE session_id = ? ORDER BY seq');
  const selRecent = db.prepare('SELECT data FROM (SELECT seq, data FROM events ORDER BY seq DESC LIMIT ?) ORDER BY seq');
  const upSess = db.prepare('INSERT INTO sessions (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data');
  const allSess = db.prepare('SELECT data FROM sessions');
  const insLesson = db.prepare(
    'INSERT INTO lessons (id, text, project, tags, score, uses, data) VALUES (@id, @text, @project, @tags, @score, @uses, @data) ' +
      'ON CONFLICT(id) DO UPDATE SET text=excluded.text, project=excluded.project, tags=excluded.tags, score=excluded.score, uses=excluded.uses, data=excluded.data',
  );
  const getLesson = db.prepare('SELECT data FROM lessons WHERE id = ?');
  const delLesson = db.prepare('DELETE FROM lessons WHERE id = ?');
  const selAll = db.prepare('SELECT data FROM events ORDER BY seq');
  const allLessons = db.prepare('SELECT data FROM lessons ORDER BY score DESC, uses DESC');
  const searchLessons = db.prepare(
    "SELECT data FROM lessons WHERE (text LIKE @q ESCAPE '!' OR tags LIKE @q ESCAPE '!') ORDER BY score DESC, uses DESC",
  );
  const rows = (r: unknown[]): string[] => r.map((x) => (x as { data: string }).data);
  const putLesson = (l: Lesson): void => {
    insLesson.run({ id: l.id, text: l.text, project: l.project ?? null, tags: JSON.stringify(l.tags), score: l.score, uses: l.uses, data: JSON.stringify(l) });
  };
  return {
    kind: 'sqlite',
    addEvent(ev) {
      const ok = insEv.run(ev.id, ev.session.id, ev.ts, ev.kind, JSON.stringify(ev)).changes > 0;
      if (ok) appendReplay(home, ev);
      return ok;
    },
    sessionEvents: (id) => rows(selSess.all(id)).map((d) => JSON.parse(d) as AgentEvent),
    recent: (n) => rows(selRecent.all(n)).map((d) => JSON.parse(d) as AgentEvent),
    upsertSession: (s) => void upSess.run(s.id, JSON.stringify(s)),
    sessions: () => rows(allSess.all()).map((d) => JSON.parse(d) as SessionSummary),
    addLesson: putLesson,
    updateLesson: putLesson,
    deleteLesson: (id) => delLesson.run(id).changes > 0,
    allEvents: () => rows(selAll.all()).map((d) => JSON.parse(d) as AgentEvent),
    getLesson(id) {
      const r = getLesson.get(id) as { data: string } | undefined;
      return r ? (JSON.parse(r.data) as Lesson) : undefined;
    },
    searchLessons(q, project) {
      const list = q
        ? rows(searchLessons.all({ q: `%${q.replace(/[!%_]/g, (c) => '!' + c)}%` }))
        : rows(allLessons.all());
      return list.map((d) => JSON.parse(d) as Lesson).filter((l) => lessonMatches(l, undefined, project));
    },
    close: () => db.close(),
  };
}

function memoryStore(home: string): Store {
  const events: AgentEvent[] = [];
  const ids = new Set<string>();
  const sessions = new Map<string, SessionSummary>();
  const lessons = new Map<string, Lesson>();
  return {
    kind: 'memory',
    addEvent(ev) {
      if (ids.has(ev.id)) return false;
      ids.add(ev.id);
      events.push(ev);
      appendReplay(home, ev);
      return true;
    },
    sessionEvents: (id) => events.filter((e) => e.session.id === id),
    recent: (n) => events.slice(-n),
    upsertSession: (s) => void sessions.set(s.id, s),
    sessions: () => [...sessions.values()],
    addLesson: (l) => void lessons.set(l.id, l),
    updateLesson: (l) => void lessons.set(l.id, l),
    getLesson: (id) => lessons.get(id),
    deleteLesson: (id) => lessons.delete(id),
    allEvents: () => [...events],
    searchLessons: (q, project) => [...lessons.values()].filter((l) => lessonMatches(l, q, project)).sort(byScore),
    close: () => undefined,
  };
}
