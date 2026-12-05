import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startEngine } from '@agent-city/engine';
import { createEvent, type Lesson } from '@agent-city/spec';
import { createContext, run, type Context } from '../src/index.js';

let root: string;
let engine: Awaited<ReturnType<typeof startEngine>>;
let out: string[];
let ctx: Context;
let asked: string[];
let answer: boolean;

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-cli-ma-'));
  engine = await startEngine({ port: 0, home: path.join(root, '.agentcity'), forceMemoryStore: true });
  out = [];
  asked = [];
  answer = false;
  ctx = createContext({
    userHome: root, port: engine.port, log: (s) => out.push(s), error: (s) => out.push('ERR ' + s),
    confirm: async (q) => { asked.push(q); return answer; },
  }, { AGENTCITY_HOME: path.join(root, '.agentcity'), LANG: 'en_US.UTF-8' });
});
afterEach(async () => {
  await engine.close();
  fs.rmSync(root, { recursive: true, force: true });
});

const base = () => `http://127.0.0.1:${engine.port}`;
const lessons = async (): Promise<Lesson[]> => (await (await fetch(`${base()}/lessons`)).json()) as Lesson[];
async function addLesson(): Promise<string> {
  expect(await run(['memory', 'add', 'Run', 'migrations', '--evidence', 'pnpm test ok', '--tag', 'db'], ctx)).toBe(0);
  return (await lessons())[0]!.id;
}

describe('agentcity memory edit / rm', () => {
  it('edits text and tags', async () => {
    const id = await addLesson();
    expect(await run(['memory', 'edit', id, '--text', 'Run migrations first', '--tags', 'db, tests'], ctx)).toBe(0);
    expect((await lessons())[0]).toMatchObject({ text: 'Run migrations first', tags: ['db', 'tests'], evidence: 'pnpm test ok' });
    expect(out.at(-1)).toContain('Run migrations first');
  });

  it('fails without changes or with an unknown id', async () => {
    const id = await addLesson();
    expect(await run(['memory', 'edit', id], ctx)).toBe(1);
    expect(await run(['memory', 'edit', 'nope', '--text', 'x'], ctx)).toBe(1);
    expect(out.at(-1)).toContain('lesson not found');
  });

  it('rm asks for confirmation and keeps the lesson when declined', async () => {
    const id = await addLesson();
    expect(await run(['memory', 'rm', id], ctx)).toBe(0);
    expect(asked[0]).toContain(id);
    expect(out.at(-1)).toContain('Cancelled');
    expect(await lessons()).toHaveLength(1);
    answer = true;
    expect(await run(['memory', 'rm', id], ctx)).toBe(0);
    expect(await lessons()).toHaveLength(0);
  });

  it('rm --yes deletes without asking', async () => {
    const id = await addLesson();
    expect(await run(['memory', 'rm', id, '--yes'], ctx)).toBe(0);
    expect(asked).toEqual([]);
    expect(await lessons()).toHaveLength(0);
  });
});

describe('agentcity audit', () => {
  const seed = async (): Promise<void> => {
    const ev = (sid: string, ts: string) => createEvent({ ts, source: { tool: 'codex' }, session: { id: sid }, agent: { id: 'a' }, kind: 'step.end', step: { action: 'Bash', category: 'execute', target: 'ls', status: 'ok', costUsd: 0.1 } });
    await fetch(`${base()}/events`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify([ev('s1', '2026-01-01T00:00:00Z'), ev('s2', '2026-03-01T00:00:00Z')]) });
  };

  it('exports csv to a file with filters', async () => {
    await seed();
    const file = path.join(root, 'out', 'audit.csv');
    expect(await run(['audit', 'export', '--format', 'csv', '--session', 's2', '--out', file], ctx)).toBe(0);
    const lines = fs.readFileSync(file, 'utf8').trim().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]!.startsWith('seq,ts,eventId,sessionId')).toBe(true);
    expect(lines[1]).toContain('s2');
    expect(out.at(-1)).toContain(file);
  });

  it('exports json to stdout with a date range', async () => {
    await seed();
    expect(await run(['audit', 'export', '--from', '2026-02-01'], ctx)).toBe(0);
    const rows = JSON.parse(out.at(-1)!) as { sessionId: string; costUsd: number }[];
    expect(rows).toEqual([expect.objectContaining({ sessionId: 's2', costUsd: 0.1 })]);
    expect(await run(['audit', 'export', '--format', 'xml'], ctx)).toBe(1);
  });

  it('verify reports ok and exits 2 when the chain is broken', async () => {
    await seed();
    expect(await run(['audit', 'verify'], ctx)).toBe(0);
    expect(out.at(-1)).toContain('Audit chain OK: 2 rows');
    const file = path.join(root, '.agentcity', 'audit.jsonl');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('"ls"', '"rm"'));
    expect(await run(['audit', 'verify'], ctx)).toBe(2);
    expect(out.at(-1)).toContain('BROKEN at row 1');
    expect(out.at(-1)).toContain('row content was modified [content hash mismatch]');
  });
});
