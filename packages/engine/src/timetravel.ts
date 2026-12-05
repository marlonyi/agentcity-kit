import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { ForkResult, RewindResult } from '@agent-city/spec';
import { isSymlink, resolveInside, type StoredChange } from './snapshots.js';

export class TimeTravelError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Plan = { write: { rel: string; content: string }[]; remove: string[]; skipped: string[] };

/** For each file touched from the checkpoint on, the earliest 'before' state in that range. */
export function planRewind(changes: StoredChange[], checkpointId: string): Plan {
  const i = changes.findIndex((c) => c.eventId === checkpointId);
  if (i < 0) throw new TimeTravelError(404, 'checkpoint not found');
  const first = new Map<string, StoredChange>();
  for (const c of changes.slice(i)) if (!first.has(c.path)) first.set(c.path, c);
  const plan: Plan = { write: [], remove: [], skipped: [] };
  for (const [rel, c] of first) {
    if (c.skipped) plan.skipped.push(rel);
    else if (c.created) plan.remove.push(rel);
    else if (c.before !== null) plan.write.push({ rel, content: c.before });
    else plan.skipped.push(rel);
  }
  return plan;
}

/** Applies a plan under root; every path must stay inside root (no traversal, no symlink escapes). */
export function applyPlan(root: string, plan: Plan): RewindResult {
  for (const rel of [...plan.write.map((w) => w.rel), ...plan.remove]) {
    if (!resolveInside(root, rel)) throw new TimeTravelError(400, `path outside cwd: ${rel}`);
  }
  const out: RewindResult = { restored: [], deleted: [], skipped: [...plan.skipped] };
  for (const w of plan.write) {
    const abs = resolveInside(root, w.rel)!.abs;
    if (isSymlink(abs)) {
      out.skipped.push(w.rel);
      continue;
    }
    try {
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, w.content);
      out.restored.push(w.rel);
    } catch {
      out.skipped.push(w.rel);
    }
  }
  for (const rel of plan.remove) {
    const abs = resolveInside(root, rel)!.abs;
    if (isSymlink(abs)) {
      out.skipped.push(rel);
      continue;
    }
    try {
      fs.rmSync(abs, { force: true });
      out.deleted.push(rel);
    } catch {
      out.skipped.push(rel);
    }
  }
  return out;
}

const git = (cwd: string, args: string[]): Promise<string> =>
  new Promise((resolve, reject) => {
    execFile('git', args, { cwd, timeout: 15_000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, stdout) =>
      err ? reject(err) : resolve(String(stdout)));
  });

/** Brings uncommitted work of the original tree into the worktree (tracked via stash create, untracked by copy). */
async function carryUncommitted(top: string, worktree: string): Promise<void> {
  const sha = (await git(top, ['stash', 'create'])).trim();
  if (sha) await git(worktree, ['stash', 'apply', sha]);
  const untracked = (await git(top, ['ls-files', '--others', '--exclude-standard', '-z'])).split('\0').filter(Boolean);
  for (const rel of untracked) {
    const src = resolveInside(top, rel);
    const dst = resolveInside(worktree, rel);
    if (!src || !dst || isSymlink(src.abs)) continue;
    try {
      fs.mkdirSync(path.dirname(dst.abs), { recursive: true });
      fs.copyFileSync(src.abs, dst.abs);
    } catch {
      // best effort
    }
  }
}

export async function forkSession(cwd: string, changes: StoredChange[], checkpointId: string, name?: string): Promise<ForkResult> {
  const plan = planRewind(changes, checkpointId);
  let top: string;
  try {
    top = path.resolve((await git(cwd, ['rev-parse', '--show-toplevel'])).trim());
  } catch {
    throw new TimeTravelError(409, 'fork requires the session cwd to be a git repository (git rev-parse failed)');
  }
  const short = checkpointId.slice(-6).toLowerCase().replace(/[^a-z0-9]/g, '') || Date.now().toString(36);
  const safe = (name ?? path.basename(top)).replace(/[^A-Za-z0-9_.-]/g, '-').replace(/^[.-]+/, '').slice(0, 60) || 'session';
  const branch = `agentcity/fork-${short}`;
  const worktree = path.join(path.dirname(top), `${safe}-fork-${short}`);
  try {
    await git(top, ['worktree', 'add', '-b', branch, worktree, 'HEAD']);
  } catch (e) {
    throw new TimeTravelError(409, `git worktree add failed: ${(e as Error).message.split('\n')[0]}`);
  }
  try {
    await carryUncommitted(top, worktree);
  } catch {
    // the fork still starts from HEAD plus the checkpoint files
  }
  const sub = path.relative(fs.realpathSync(top), fs.realpathSync(path.resolve(cwd)));
  const applied = applyPlan(path.join(worktree, sub), plan);
  return { branch, worktree, applied };
}

export type TimeTravelDeps = {
  snapshots: {
    files(id: string): unknown;
    checkpoints(id: string): unknown;
    changes(id: string): StoredChange[];
    openCount(id: string): number;
  };
  sessionCwd(id: string): string | undefined;
  isPaused(id: string): boolean;
  /** Emits an agentcity 'metric' event; details go in the documented `timeTravel` extension field. */
  emit(sessionId: string, action: string, summary: string, timeTravel: Record<string, unknown>): void;
};

/** Handles /sessions/:id/{files,checkpoints,rewind,fork}. Returns null when the route does not match. */
export function createTimeTravelRoutes(d: TimeTravelDeps) {
  return async (method: string, p: string, readBody: () => Promise<unknown>): Promise<{ status: number; data: unknown } | null> => {
    const mm = p.match(/^\/sessions\/([^/]+)\/(files|checkpoints|rewind|fork)$/);
    if (!mm) return null;
    let id: string;
    try {
      id = decodeURIComponent(mm[1] ?? '');
    } catch {
      return { status: 400, data: { error: 'bad session id' } };
    }
    const op = mm[2];
    try {
      if (method === 'GET' && op === 'files') return { status: 200, data: d.snapshots.files(id) };
      if (method === 'GET' && op === 'checkpoints') return { status: 200, data: d.snapshots.checkpoints(id) };
      if (method !== 'POST' || (op !== 'rewind' && op !== 'fork')) return null;
      const body = (await readBody()) as { checkpointId?: unknown; name?: unknown } | undefined;
      if (!body || typeof body.checkpointId !== 'string') throw new TimeTravelError(400, 'checkpointId required');
      const checkpointId = body.checkpointId;
      const cwd = d.sessionCwd(id);
      if (!cwd) throw new TimeTravelError(409, 'session has no cwd');
      const changes = d.snapshots.changes(id);
      if (op === 'rewind') {
        if (!d.isPaused(id)) throw new TimeTravelError(409, 'pause the session before rewinding');
        if (d.snapshots.openCount(id) > 0) throw new TimeTravelError(409, 'a write is still in progress; wait for it to finish');
        const result = applyPlan(cwd, planRewind(changes, checkpointId));
        d.emit(id, 'agentcity.rewind', `Rewound to ${checkpointId}: ${result.restored.length} restored, ${result.deleted.length} deleted`, {
          op: 'rewind', checkpointId, result,
        });
        return { status: 200, data: result };
      }
      const name = typeof body.name === 'string' ? body.name : undefined;
      const result = await forkSession(cwd, changes, checkpointId, name);
      d.emit(id, 'agentcity.fork', `Forked at ${checkpointId} into ${result.branch}`, {
        op: 'fork', checkpointId, result: result.applied, branch: result.branch, worktree: result.worktree,
      });
      return { status: 200, data: result };
    } catch (e) {
      if (e instanceof TimeTravelError) return { status: e.status, data: { error: e.message } };
      return { status: 500, data: { error: 'internal error' } };
    }
  };
}
