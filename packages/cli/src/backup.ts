import fs from 'node:fs';
import path from 'node:path';

export type BackupEntry = { original: string; file: string | null };
export type Manifest = { createdAt: string; entries: BackupEntry[] };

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

/** Restores exactly; files absent at backup time are deleted. */
export function restoreBackup(dir: string): { restored: string[]; removed: string[] } {
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')) as Manifest;
  const restored: string[] = [];
  const removed: string[] = [];
  for (const e of m.entries) {
    if (e.file) {
      fs.mkdirSync(path.dirname(e.original), { recursive: true });
      fs.copyFileSync(path.join(dir, e.file), e.original);
      restored.push(e.original);
    } else if (fs.existsSync(e.original)) {
      fs.rmSync(e.original);
      removed.push(e.original);
    }
  }
  fs.writeFileSync(path.join(dir, 'restored'), new Date().toISOString());
  return { restored, removed };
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
