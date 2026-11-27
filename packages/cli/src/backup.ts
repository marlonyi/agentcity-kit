import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** `sha256`: hash of the content AgentCity wrote at init; a mismatch at uninstall means the user edited the file. */
export type BackupEntry = { original: string; file: string | null; sha256?: string };
export type Manifest = { createdAt: string; entries: BackupEntry[] };

export const sha256File = (file: string): string | undefined =>
  fs.existsSync(file) ? createHash('sha256').update(fs.readFileSync(file)).digest('hex') : undefined;

export const backupsDir = (home: string): string => path.join(home, 'backups');

/** Copies each file (byte for byte) to backups/<timestamp>/ and records absent files. */
export function createBackup(home: string, files: string[], now = new Date()): string {
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  let dir = path.join(backupsDir(home), stamp);
  for (let i = 1; fs.existsSync(dir); i++) dir = path.join(backupsDir(home), `${stamp}-${i}`);
  fs.mkdirSync(dir, { recursive: true });
  const entries: BackupEntry[] = [...new Set(files)].map((original, i) => {
    if (!fs.existsSync(original)) return { original, file: null };
    const file = `${i}-${path.basename(original)}`;
    fs.copyFileSync(original, path.join(dir, file));
    return { original, file };
  });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ createdAt: now.toISOString(), entries } satisfies Manifest, null, 2));
  return dir;
}

export function latestBackup(home: string): string | undefined {
  const root = backupsDir(home);
  if (!fs.existsSync(root)) return undefined;
  const dirs = fs.readdirSync(root).filter((d) => fs.existsSync(path.join(root, d, 'manifest.json')) && !fs.existsSync(path.join(root, d, 'restored'))).sort();
  const last = dirs.at(-1);
  return last ? path.join(root, last) : undefined;
}

/** After init writes the configs, records the hash of what was written in every pending backup that covers them. */
export function recordWritten(home: string, files: string[]): void {
  const set = new Set(files);
  for (const d of pendingBackups(home)) {
    const mf = path.join(d, 'manifest.json');
    const m = JSON.parse(fs.readFileSync(mf, 'utf8')) as Manifest;
    let dirty = false;
    for (const e of m.entries) {
      if (!set.has(e.original)) continue;
      const h = sha256File(e.original);
      if (h) e.sha256 = h; else delete e.sha256;
      dirty = true;
    }
    if (dirty) fs.writeFileSync(mf, JSON.stringify(m, null, 2));
  }
}

/**
 * Per file: unchanged since init => restored byte for byte (or deleted if absent before init);
 * edited by the user after init => left in place and reported in `edited`, so the owning adapter can
 * surgically remove only AgentCity entries.
 */
export function restoreBackup(dir: string): { restored: string[]; removed: string[]; edited: string[] } {
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')) as Manifest;
  const restored: string[] = [];
  const removed: string[] = [];
  const edited: string[] = [];
  for (const e of m.entries) {
    const cur = sha256File(e.original);
    const sameAsBackup = e.file ? cur !== undefined && cur === sha256File(path.join(dir, e.file)) : cur === undefined;
    if (sameAsBackup) continue;
    if (e.sha256 === undefined || cur !== e.sha256) {
      if (cur !== undefined) edited.push(e.original);
      continue;
    }
    if (e.file) {
      fs.mkdirSync(path.dirname(e.original), { recursive: true });
      fs.copyFileSync(path.join(dir, e.file), e.original);
      restored.push(e.original);
    } else {
      fs.rmSync(e.original);
      removed.push(e.original);
    }
  }
  fs.writeFileSync(path.join(dir, 'restored'), new Date().toISOString());
  return { restored, removed, edited };
}

/** Backups not yet restored, newest first. */
export function pendingBackups(home: string): string[] {
  const root = backupsDir(home);
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root)
    .filter((d) => fs.existsSync(path.join(root, d, 'manifest.json')) && !fs.existsSync(path.join(root, d, 'restored')))
    .sort().reverse().map((d) => path.join(root, d));
}

/** Files already protected by a pending backup (re-running init must not back up our own changes). */
export function coveredFiles(home: string): Set<string> {
  const out = new Set<string>();
  for (const d of pendingBackups(home)) {
    const m = JSON.parse(fs.readFileSync(path.join(d, 'manifest.json'), 'utf8')) as Manifest;
    for (const e of m.entries) out.add(e.original);
  }
  return out;
}
