import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { openSqliteFile, type Db } from '@agent-city/engine';
import { PEER_HANDLE_RE } from '@agent-city/spec';

/**
 * Server storage (SQLite in the data directory): people, device-token HASHES and an access log.
 * Agent events are never written here: the hub keeps them in memory only.
 */
export type Role = 'admin' | 'member';
export type User = {
  id: string; sub: string; email: string; name: string; handle: string; role: Role; active: boolean; createdAt: string;
  /** Bumped on logout and deactivation: invalidates every earlier session cookie. */
  sessionVersion: number;
};
export type TokenInfo = { id: string; name: string; createdAt: string; lastUsedAt?: string };
export type AccessEntry = { seq: number; ts: string; actor: string; action: string; target?: string };

export const TOKEN_PREFIX = 'acs_';
const now = (): string => new Date().toISOString();
const newId = (): string => randomBytes(9).toString('base64url');
export const hashToken = (t: string): string => createHash('sha256').update(t).digest('hex');

/** A handle that satisfies the spec's peer handle rule, derived from the e-mail's local part. */
export function handleFrom(email: string, name: string): string {
  const base = (email.split('@')[0] || name || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}_.-]/gu, '').slice(0, 32);
  return PEER_HANDLE_RE.test(base) ? base : `user-${randomBytes(3).toString('hex')}`;
}

export type ServerStore = ReturnType<typeof createServerStore>;

export function createServerStore(dataDir: string) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db: Db | null = openSqliteFile(path.join(dataDir, 'server.db'));
  if (!db) throw new Error('SQLite is required for the AgentCity server (Node >= 22.13)');
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, sub TEXT UNIQUE NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL,
      handle TEXT UNIQUE NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL, created_at TEXT NOT NULL,
      session_version INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS tokens (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, hash TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL, last_used_at TEXT, revoked INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS access_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, actor TEXT NOT NULL,
      action TEXT NOT NULL, target TEXT);
  `);

  const row = (r: unknown): User | undefined => {
    if (!r) return undefined;
    const o = r as Record<string, unknown>;
    return {
      id: String(o.id), sub: String(o.sub), email: String(o.email), name: String(o.name), handle: String(o.handle),
      role: o.role === 'admin' ? 'admin' : 'member', active: Number(o.active) === 1, createdAt: String(o.created_at),
      sessionVersion: Number(o.session_version ?? 0),
    };
  };
  const log = (actor: string, action: string, target?: string): void => {
    db.prepare('INSERT INTO access_log (ts, actor, action, target) VALUES (?, ?, ?, ?)').run(now(), actor, action, target ?? null);
  };

  return {
    /** A random secret kept in the database (session cookies), created on first start. */
    secret(): Buffer {
      const r = db.prepare("SELECT v FROM meta WHERE k = 'session_secret'").get() as { v?: string } | undefined;
      if (r?.v) return Buffer.from(r.v, 'base64');
      const s = randomBytes(32);
      db.prepare("INSERT INTO meta (k, v) VALUES ('session_secret', ?)").run(s.toString('base64'));
      return s;
    },

    /**
     * Creates the user on first login or refreshes the name (and the e-mail when the provider verified it).
     * Role comes from configuration: verified e-mails listed in `adminEmails` are admins, everyone else a member.
     */
    loginUser(sub: string, email: string, emailVerified: boolean, name: string, adminEmails: readonly string[]): User {
      const role: Role = emailVerified && adminEmails.includes(email) ? 'admin' : 'member';
      const existing = row(db.prepare('SELECT * FROM users WHERE sub = ?').get(sub));
      if (existing) {
        const newEmail = emailVerified ? email : existing.email;
        if (newEmail !== existing.email) log(existing.handle, 'user.email_changed');
        if (role !== existing.role) log(existing.handle, 'user.role_changed', role);
        db.prepare('UPDATE users SET email = ?, name = ?, role = ? WHERE id = ?').run(newEmail, name, role, existing.id);
        log(existing.handle, 'login');
        return { ...existing, email: newEmail, name, role };
      }
      const base = handleFrom(email, name);
      let handle = base;
      for (let i = 2; db.prepare('SELECT 1 FROM users WHERE handle = ?').get(handle); i++) handle = `${base.slice(0, 36)}-${i}`;
      const user: User = { id: newId(), sub, email, name, handle, role, active: true, createdAt: now(), sessionVersion: 0 };
      db.prepare('INSERT INTO users (id, sub, email, name, handle, role, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)')
        .run(user.id, sub, email, name, handle, role, user.createdAt);
      log(handle, 'user.created', role);
      return user;
    },

    /** Logs out everywhere: every session cookie issued so far stops working. */
    endSessions(user: User): void {
      db.prepare('UPDATE users SET session_version = session_version + 1 WHERE id = ?').run(user.id);
    },

    user: (id: string): User | undefined => row(db.prepare('SELECT * FROM users WHERE id = ?').get(id)),
    users: (): User[] => (db.prepare('SELECT * FROM users ORDER BY created_at').all() as unknown[]).map((r) => row(r)!),

    setActive(admin: User, userId: string, active: boolean): User | undefined {
      const u = row(db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
      if (!u || u.id === admin.id) return undefined; // an admin cannot lock themselves out
      db.prepare('UPDATE users SET active = ?, session_version = session_version + 1 WHERE id = ?').run(active ? 1 : 0, userId);
      if (!active) db.prepare('UPDATE tokens SET revoked = 1 WHERE user_id = ?').run(userId);
      log(admin.handle, active ? 'user.activated' : 'user.deactivated', u.handle);
      return { ...u, active };
    },

    /** Returns the token once; only its sha256 is stored. */
    createToken(user: User, name: string): { id: string; token: string } {
      const token = TOKEN_PREFIX + randomBytes(32).toString('base64url');
      const id = newId();
      db.prepare('INSERT INTO tokens (id, user_id, name, hash, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(id, user.id, name.slice(0, 60), hashToken(token), now());
      log(user.handle, 'token.created', name.slice(0, 60));
      return { id, token };
    },
    tokens: (user: User): TokenInfo[] =>
      (db.prepare('SELECT id, name, created_at, last_used_at FROM tokens WHERE user_id = ? AND revoked = 0 ORDER BY created_at').all(user.id) as Record<string, unknown>[])
        .map((r) => ({ id: String(r.id), name: String(r.name), createdAt: String(r.created_at), ...(r.last_used_at ? { lastUsedAt: String(r.last_used_at) } : {}) })),
    revokeToken(user: User, id: string): boolean {
      const ok = Number(db.prepare('UPDATE tokens SET revoked = 1 WHERE id = ? AND user_id = ? AND revoked = 0').run(id, user.id).changes) > 0;
      if (ok) log(user.handle, 'token.revoked', id);
      return ok;
    },
    /** The active user owning this token, or undefined (unknown, revoked or deactivated). Constant-time compare. */
    userForToken(token: string): (User & { tokenId: string }) | undefined {
      if (!token.startsWith(TOKEN_PREFIX) || token.length > 100) return undefined;
      const h = hashToken(token);
      const r = db.prepare('SELECT id, user_id FROM tokens WHERE hash = ? AND revoked = 0').get(h) as Record<string, string> | undefined;
      if (!r) return undefined;
      const u = row(db.prepare('SELECT * FROM users WHERE id = ?').get(r.user_id));
      if (!u?.active) return undefined;
      db.prepare('UPDATE tokens SET last_used_at = ? WHERE id = ?').run(now(), r.id);
      return { ...u, tokenId: String(r.id) };
    },

    log,
    /** Keeps the access log bounded: rows older than `days` are deleted. */
    pruneAccessLog(days = 365): void {
      db.prepare('DELETE FROM access_log WHERE ts < ?').run(new Date(Date.now() - days * 86_400_000).toISOString());
    },
    accessLog: (limit = 200): AccessEntry[] =>
      (db.prepare('SELECT seq, ts, actor, action, target FROM access_log ORDER BY seq DESC LIMIT ?').all(limit) as Record<string, unknown>[])
        .map((r) => ({ seq: Number(r.seq), ts: String(r.ts), actor: String(r.actor), action: String(r.action), ...(r.target ? { target: String(r.target) } : {}) })),
    close: (): void => db.close(),
  };
}
