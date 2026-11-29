import { createRequire } from 'node:module';
import process from 'node:process';

/** The subset of a synchronous SQLite handle the engine uses (node:sqlite DatabaseSync). */
export type Db = {
  exec(sql: string): void;
  prepare(sql: string): { run(...a: unknown[]): { changes: number | bigint }; all(...a: unknown[]): unknown[]; get(...a: unknown[]): unknown };
  close(): void;
};

type DatabaseSyncCtor = new (file: string) => Db;
let ctor: DatabaseSyncCtor | null | undefined;
let warned = false;

/**
 * Loads node:sqlite (built into Node >= 22.13, no native addon to compile on install).
 * Its one-time ExperimentalWarning is swallowed so it never shows up in the user's terminal.
 */
function loadDatabaseSync(): DatabaseSyncCtor | null {
  if (ctor !== undefined) return ctor;
  const original = process.emitWarning;
  process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    const text = typeof warning === 'string' ? warning : warning.message;
    if (/SQLite is an experimental feature/i.test(text)) return;
    return (original as (...a: unknown[]) => void).call(process, warning, ...rest);
  }) as typeof process.emitWarning;
  try {
    ctor = (createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: DatabaseSyncCtor }).DatabaseSync;
  } catch {
    ctor = null;
  } finally {
    process.emitWarning = original;
  }
  return ctor;
}

/**
 * Opens (or creates) a SQLite file. Returns null when SQLite is unavailable; callers then keep data
 * in memory, and a single warning tells the user that nothing will persist.
 */
export function openSqliteFile(file: string): Db | null {
  const Database = loadDatabaseSync();
  try {
    if (!Database) throw new Error('node:sqlite not available (Node >= 22.13 required)');
    const db = new Database(file);
    // node:sqlite throws on a second close(); the engine may close the same handle twice on shutdown.
    const closeOnce = db.close.bind(db);
    let open = true;
    db.close = () => { if (open) { open = false; closeOnce(); } };
    return db;
  } catch (err) {
    if (!warned) {
      warned = true;
      process.stderr.write(`[agentcity] SQLite unavailable, data will NOT persist: ${(err as Error).message}\n`);
    }
    return null;
  }
}
