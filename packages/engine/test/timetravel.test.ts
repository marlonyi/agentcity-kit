import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createEvent, type AgentEvent } from '@agent-city/spec';
import { applyPlan, planRewind, sessionCardMarkdown, startEngine, type EngineHandle } from '../src/index.js';

let home: string;
let cwd: string;
let root: string;
let engine: EngineHandle | undefined;
let base: string;

const hasGit = (() => {
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

beforeEach(() => {
  root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-tt-')));
  home = path.join(root, 'home');
  cwd = path.join(root, 'proj');
  fs.mkdirSync(path.join(cwd, 'src'), { recursive: true });
});
afterEach(async () => {
  await engine?.close();
  engine = undefined;
  fs.rmSync(root, { recursive: true, force: true });
});

const ev = (kind: string, target?: string, over: Partial<AgentEvent> = {}): AgentEvent =>
  createEvent({
    source: { tool: 'claude-code' }, session: { id: 's1', cwd }, agent: { id: 'main' }, kind,
    ...(target !== undefined ? { step: { action: 'Edit', category: 'write', target } } : {}), ...over,
  });
async function post(p: string, body: unknown): Promise<{ status: number; json: any }> {
  const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json() };
}
const get = async (p: string): Promise<any> => (await fetch(base + p)).json();

/** Simulates a hook: pre-tool, the tool writes, then step.end. */
async function write(target: string, content: string): Promise<void> {
  expect((await post('/hooks/pre-tool', { event: ev('step.start', target) })).json.decision).toBe('allow');
  fs.writeFileSync(path.resolve(cwd, target), content);
  await post('/events', ev('step.end', undefined, { step: { action: 'Edit', category: 'write', target, status: 'ok' } }));
}

describe.each([false, true])('time travel (memory store: %s)', (forceMemoryStore) => {
  beforeEach(async () => {
    engine = await startEngine({ port: 0, home, forceMemoryStore, approvalTimeoutMs: 500 });
    base = `http://127.0.0.1:${engine.port}`;
    await post('/events', ev('session.start'));
  });

  it('captures before/after and builds checkpoints', async () => {
    fs.writeFileSync(path.join(cwd, 'src/cart.ts'), 'v1');
    await write('src/cart.ts', 'v2');
    const files = await get('/sessions/s1/files');
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ path: 'src/cart.ts', before: 'v1', after: 'v2', created: false, deleted: false, action: 'Edit' });
    const cps = await get('/sessions/s1/checkpoints');
    expect(cps[0]).toMatchObject({ label: 'Before Edit src/cart.ts', labelKey: 'checkpoint.before', labelParams: { action: 'Edit', path: 'src/cart.ts' }, files: ['src/cart.ts'] });
  });

  it('skips secret, too-large, binary and outside-cwd', async () => {
    // default policies deny .env writes (and denied writes leave no snapshot); allow all to test capture itself
    await fetch(base + '/policies', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '[]' });
    fs.writeFileSync(path.join(cwd, '.env'), 'A=1');
    fs.writeFileSync(path.join(cwd, 'tok.ts'), 'const k = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";');
    fs.writeFileSync(path.join(cwd, 'big.txt'), 'x'.repeat(600 * 1024));
    fs.writeFileSync(path.join(cwd, 'bin.dat'), Buffer.from([1, 0, 2]));
    fs.writeFileSync(path.join(root, 'out.txt'), 'outside');
    await write('.env', 'A=2');
    await write('tok.ts', 'y');
    await write('big.txt', 'z');
    await write('bin.dat', 'w');
    await write('../out.txt', 'changed');
    const files: any[] = await get('/sessions/s1/files');
    const by = Object.fromEntries(files.map((f) => [f.path, f]));
    expect(by['.env']).toMatchObject({ skipped: 'secret', before: null, after: null });
    expect(by['tok.ts']).toMatchObject({ skipped: 'secret', before: null, after: null });
    expect(by['big.txt']).toMatchObject({ skipped: 'too-large', before: null, after: null });
    expect(by['bin.dat']).toMatchObject({ skipped: 'binary', before: null, after: null });
    expect(by['../out.txt']).toMatchObject({ skipped: 'outside-cwd', before: null });
    expect(JSON.stringify(files)).not.toContain('ghp_');
    expect(await get('/sessions/s1/checkpoints')).toEqual([]);
  });

  it('rewind requires pause, restores edits and deletes created files', async () => {
    fs.writeFileSync(path.join(cwd, 'src/a.ts'), 'a1');
    await write('src/a.ts', 'a2');
    await write('src/new.ts', 'new');
    await write('src/a.ts', 'a3');
    const cps = await get('/sessions/s1/checkpoints');
    expect(cps).toHaveLength(3);
    expect((await post('/sessions/s1/rewind', { checkpointId: cps[0].id })).status).toBe(409);
    await post('/sessions/s1/control', { type: 'pause' });
    const r = await post('/sessions/s1/rewind', { checkpointId: cps[0].id });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ restored: ['src/a.ts'], deleted: ['src/new.ts'], skipped: [] });
    expect(fs.readFileSync(path.join(cwd, 'src/a.ts'), 'utf8')).toBe('a1');
    expect(fs.existsSync(path.join(cwd, 'src/new.ts'))).toBe(false);
    const events: any[] = await get('/sessions/s1/events');
    expect(events.some((e) => e.source.tool === 'agentcity' && e.kind === 'metric' && e.step?.action === 'agentcity.rewind' && e.timeTravel?.op === 'rewind')).toBe(true);
    expect((await post('/sessions/s1/rewind', { checkpointId: 'nope' })).status).toBe(404);
  });

  it('rewind rejects path traversal', () => {
    const plan = planRewind([{
      sessionId: 's', seq: 1, eventId: 'e', ts: '', action: 'Edit', agentId: 'a', path: '../evil.txt',
      before: 'x', after: null, created: false, deleted: false,
    }], 'e');
    expect(() => applyPlan(cwd, plan)).toThrow(/outside cwd/);
    expect(fs.existsSync(path.join(root, 'evil.txt'))).toBe(false);
  });

  it('fork returns 409 when cwd is not a git repo', async () => {
    let insideRepo = false;
    if (hasGit) {
      try {
        execFileSync('git', ['rev-parse'], { cwd, stdio: 'ignore' });
        insideRepo = true;
      } catch {
        // expected: tmp dir is not a repo
      }
    }
    if (insideRepo) return;
    fs.writeFileSync(path.join(cwd, 'src/a.ts'), 'a1');
    await write('src/a.ts', 'a2');
    const [cp] = await get('/sessions/s1/checkpoints');
    const r = await post('/sessions/s1/fork', { checkpointId: cp.id });
    expect(r.status).toBe(409);
    expect(r.json.error).toMatch(/git/);
  });

  it.skipIf(!hasGit)('fork creates a worktree with the checkpoint state', async () => {
    const g = (...a: string[]): string => execFileSync('git', a, { cwd, encoding: 'utf8' });
    g('init', '-q');
    g('config', 'user.email', 't@t');
    g('config', 'user.name', 't');
    g('config', 'commit.gpgsign', 'false');
    fs.writeFileSync(path.join(cwd, 'src/a.ts'), 'a1');
    g('add', '.');
    fs.writeFileSync(path.join(cwd, 'src/c.ts'), 'c1');
    g('add', '.');
    g('commit', '-qm', 'init');
    fs.writeFileSync(path.join(cwd, 'src/c.ts'), 'c-dirty'); // uncommitted, before the checkpoint
    fs.writeFileSync(path.join(cwd, 'notes.txt'), 'untracked');
    await write('src/a.ts', 'a2');
    await write('src/b.ts', 'b');
    const [cp] = await get('/sessions/s1/checkpoints');
    const r = await post('/sessions/s1/fork', { checkpointId: cp.id, name: 'demo' });
    expect(r.status).toBe(200);
    expect(r.json.branch).toMatch(/^agentcity\/fork-/);
    expect(path.dirname(r.json.worktree)).toBe(path.dirname(cwd));
    expect(r.json.applied).toEqual({ restored: ['src/a.ts'], deleted: ['src/b.ts'], skipped: [] });
    expect(fs.readFileSync(path.join(r.json.worktree, 'src/c.ts'), 'utf8')).toBe('c-dirty');
    expect(fs.readFileSync(path.join(r.json.worktree, 'notes.txt'), 'utf8')).toBe('untracked');
    expect(fs.readFileSync(path.join(r.json.worktree, 'src/a.ts'), 'utf8')).toBe('a1');
    expect(fs.existsSync(path.join(r.json.worktree, 'src/b.ts'))).toBe(false);
    expect(fs.readFileSync(path.join(cwd, 'src/a.ts'), 'utf8')).toBe('a2'); // original untouched
    expect(fs.existsSync(path.join(cwd, 'src/b.ts'))).toBe(true);
    g('worktree', 'remove', '--force', r.json.worktree);
  });

  it.skipIf(!hasGit)('fork from a subdirectory puts the worktree next to the repo root', async () => {
    const g = (...a: string[]): string => execFileSync('git', a, { cwd, encoding: 'utf8' });
    g('init', '-q');
    g('config', 'user.email', 't@t');
    g('config', 'user.name', 't');
    g('config', 'commit.gpgsign', 'false');
    fs.writeFileSync(path.join(cwd, 'src/a.ts'), 'a1');
    g('add', '.');
    g('commit', '-qm', 'init');
    const sub = path.join(cwd, 'src');
    const subEv = (kind: string, over: Partial<AgentEvent> = {}): AgentEvent =>
      createEvent({ source: { tool: 'claude-code' }, session: { id: 's2', cwd: sub }, agent: { id: 'main' }, kind,
        step: { action: 'Edit', category: 'write', target: 'a.ts' }, ...over });
    await post('/hooks/pre-tool', { event: subEv('step.start') });
    fs.writeFileSync(path.join(sub, 'a.ts'), 'a2');
    await post('/events', subEv('step.end'));
    const [cp] = await get('/sessions/s2/checkpoints');
    const r = await post('/sessions/s2/fork', { checkpointId: cp.id });
    expect(r.status).toBe(200);
    expect(path.dirname(r.json.worktree)).toBe(path.dirname(cwd));
    expect(fs.readFileSync(path.join(r.json.worktree, 'src/a.ts'), 'utf8')).toBe('a1');
    g('worktree', 'remove', '--force', r.json.worktree);
  });

  it('rewind is rejected while a write is still open', async () => {
    fs.writeFileSync(path.join(cwd, 'src/a.ts'), 'a1');
    await write('src/a.ts', 'a2');
    await post('/hooks/pre-tool', { event: ev('step.start', 'src/a.ts') }); // no step.end yet
    await post('/sessions/s1/control', { type: 'pause' });
    const [cp] = await get('/sessions/s1/checkpoints');
    const r = await post('/sessions/s1/rewind', { checkpointId: cp.id });
    expect(r.status).toBe(409);
    expect(r.json.error).toMatch(/in progress/);
    await post('/events', ev('step.end', 'src/a.ts'));
    expect((await post('/sessions/s1/rewind', { checkpointId: cp.id })).status).toBe(200);
  });

  it('a denied write leaves no diff or checkpoint', async () => {
    await fetch(base + '/policies', { method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify([{ id: 'no-a', target: 'a\\.ts', decision: 'deny' }]) });
    fs.writeFileSync(path.join(cwd, 'src/a.ts'), 'a1');
    const r = await post('/hooks/pre-tool', { event: ev('step.start', 'src/a.ts') });
    expect(r.json.decision).toBe('deny');
    expect(await get('/sessions/s1/files')).toEqual([]);
    expect(await get('/sessions/s1/checkpoints')).toEqual([]);
  });

  it('a file named ..config inside cwd is not treated as outside', async () => {
    fs.writeFileSync(path.join(cwd, '..config'), 'k1');
    await write('..config', 'k2');
    const [f] = await get('/sessions/s1/files');
    expect(f).toMatchObject({ path: '..config', before: 'k1', after: 'k2' });
    expect(f.skipped).toBeUndefined();
  });

  it.skipIf(!canSymlink())('symlinks are never followed for snapshots or rewind', async () => {
    fs.writeFileSync(path.join(root, 'secret-outside.txt'), 'outside');
    fs.mkdirSync(path.join(root, 'outdir'));
    fs.symlinkSync(path.join(root, 'secret-outside.txt'), path.join(cwd, 'link.txt'), 'file');
    fs.symlinkSync(path.join(root, 'outdir'), path.join(cwd, 'linkdir'), 'junction');
    await write('link.txt', 'changed-through-link');
    await write('linkdir/x.txt', 'x');
    const files: any[] = await get('/sessions/s1/files');
    const by = Object.fromEntries(files.map((f) => [f.path, f]));
    expect(by['link.txt']).toMatchObject({ skipped: 'unreadable', before: null, after: null });
    expect(by['linkdir/x.txt']).toMatchObject({ skipped: 'outside-cwd', before: null });
    const plan = planRewind([{
      sessionId: 's', seq: 1, eventId: 'e', ts: '', action: 'Edit', agentId: 'a', path: 'linkdir/y.txt',
      before: 'evil', after: null, created: false, deleted: false,
    }], 'e');
    expect(() => applyPlan(cwd, plan)).toThrow(/outside cwd/);
    expect(fs.existsSync(path.join(root, 'outdir', 'y.txt'))).toBe(false);
    const viaLink = applyPlan(cwd, planRewind([{
      sessionId: 's', seq: 1, eventId: 'e', ts: '', action: 'Edit', agentId: 'a', path: 'link.txt',
      before: 'evil', after: null, created: false, deleted: false,
    }], 'e'));
    expect(viaLink.skipped).toEqual(['link.txt']);
  });

  it('contract: shapes of /health, /files, /checkpoints, /rewind and /fork', async () => {
    expect(await get('/health')).toMatchObject({ protocolVersion: '0.6' });
    fs.writeFileSync(path.join(cwd, 'src/a.ts'), 'a1');
    await write('src/a.ts', 'a2');
    const [f] = await get('/sessions/s1/files');
    expect(Object.keys(f).sort()).toEqual(['action', 'after', 'agentId', 'before', 'created', 'deleted', 'eventId', 'path', 'ts']);
    const [cp] = await get('/sessions/s1/checkpoints');
    expect(Object.keys(cp).sort()).toEqual(['eventId', 'files', 'id', 'label', 'labelKey', 'labelParams', 'ts']);
    await post('/sessions/s1/control', { type: 'pause' });
    const rw = await post('/sessions/s1/rewind', { checkpointId: cp.id });
    expect(Object.keys(rw.json).sort()).toEqual(['deleted', 'restored', 'skipped']);
    expect((await post('/sessions/s1/rewind', {})).status).toBe(400);
    const fk = await post('/sessions/s1/fork', { checkpointId: cp.id });
    if (fk.status === 200) expect(Object.keys(fk.json).sort()).toEqual(['applied', 'branch', 'worktree']);
    else expect(fk.json).toHaveProperty('error');
  });
});

describe('session card language', () => {
  it('defaults to English and accepts es', () => {
    const evs = [createEvent({ source: { tool: 't' }, session: { id: 's' }, agent: { id: 'a' }, kind: 'session.start' })];
    expect(sessionCardMarkdown('s', evs, os.homedir())).toContain('Built with AgentCity');
    expect(sessionCardMarkdown('s', evs, os.homedir(), 'es')).toContain('Construido con AgentCity');
  });
});

function canSymlink(): boolean {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-ln-'));
  try {
    fs.writeFileSync(path.join(d, 't'), '');
    fs.symlinkSync(path.join(d, 't'), path.join(d, 'l'), 'file');
    return true;
  } catch {
    return false;
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
}
