import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startEngine } from '@agent-city/engine';
import type { Lesson } from '@agent-city/spec';
import { TEAM_FILE, createContext, parseTeamLesson, run, type Context } from '../src/index.js';

type Dev = { engine: Awaited<ReturnType<typeof startEngine>>; ctx: Context; out: string[]; answer: { yes: boolean }; asked: string[] };

let root: string;
let repo: string;
let ana: Dev;
let beto: Dev;

async function dev(name: string): Promise<Dev> {
  const home = path.join(root, name, '.agentcity');
  const engine = await startEngine({ port: 0, home, forceMemoryStore: true });
  const out: string[] = [];
  const asked: string[] = [];
  const answer = { yes: false };
  const ctx = createContext({
    userHome: path.join(root, name), port: engine.port, log: (s) => out.push(s), error: (s) => out.push('ERR ' + s),
    confirm: async (q) => { asked.push(q); return answer.yes; },
  }, { AGENTCITY_HOME: home, LANG: 'en_US.UTF-8' });
  return { engine, ctx, out, answer, asked };
}
const lessonsOf = async (d: Dev): Promise<Lesson[]> => (await (await fetch(`http://127.0.0.1:${d.engine.port}/lessons`)).json()) as Lesson[];

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-team-'));
  repo = path.join(root, 'repo');
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'src', 'deep'), { recursive: true });
  ana = await dev('ana');
  beto = await dev('beto');
});
afterEach(async () => {
  await ana.engine.close();
  await beto.engine.close();
  fs.rmSync(root, { recursive: true, force: true });
});

describe('team memory through git', () => {
  it('shares a verified lesson into the repository without secrets or personal ids', async () => {
    const secret = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789';
    expect(await run(['memory', 'add', 'Use', 'vi.useFakeTimers', '--evidence', `pnpm test ok with ${secret}`, '--tag', 'vitest'], ana.ctx)).toBe(0);
    const [l] = await lessonsOf(ana);
    // --dir inside the repository: the file goes to the repository root
    expect(await run(['memory', 'share', l!.id, '--dir', path.join(repo, 'src', 'deep')], ana.ctx)).toBe(0);
    const file = path.join(repo, TEAM_FILE);
    const text = fs.readFileSync(file, 'utf8');
    expect(text.trim().split('\n')).toHaveLength(1);
    expect(text).not.toContain(secret);
    const stored = JSON.parse(text);
    expect(Object.keys(stored).sort()).toEqual(['createdAt', 'evidence', 'id', 'tags', 'text', 'tool']);
    expect(stored).toMatchObject({ text: 'Use vi.useFakeTimers', tags: ['vitest'], tool: 'cli' });

    // sharing again does not duplicate
    expect(await run(['memory', 'share', l!.id, '--dir', repo], ana.ctx)).toBe(0);
    expect(fs.readFileSync(file, 'utf8').trim().split('\n')).toHaveLength(1);
  });

  it('pull shows every lesson and imports only after confirmation, marked as team', async () => {
    expect(await run(['memory', 'add', 'Run', 'migrations', 'first', '--evidence', 'pnpm test ok'], ana.ctx)).toBe(0);
    const [l] = await lessonsOf(ana);
    expect(await run(['memory', 'share', l!.id, '--dir', repo], ana.ctx)).toBe(0);

    expect(await run(['memory', 'pull', '--dir', repo], beto.ctx)).toBe(0);
    expect(beto.asked).toHaveLength(1);
    expect(beto.out.join('\n')).toContain('Run migrations first');
    expect(await lessonsOf(beto)).toHaveLength(0); // declined

    beto.answer.yes = true;
    expect(await run(['memory', 'pull', '--dir', repo], beto.ctx)).toBe(0);
    const got = await lessonsOf(beto);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ text: 'Run migrations first', evidence: 'pnpm test ok', verified: true, source: { tool: 'team' } });
    expect(got[0]!.tags).toContain('team');

    // nothing new the second time
    beto.out.length = 0;
    expect(await run(['memory', 'pull', '--dir', repo], beto.ctx)).toBe(0);
    expect(beto.out.join('\n')).toMatch(/up to date/);
  });

  it('skips malformed or oversized lines from the repository', async () => {
    const file = path.join(repo, TEAM_FILE);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const ok = { id: 'a', text: 'Valid lesson', tags: [], evidence: 'tests pass', tool: 'cli', createdAt: '2026-11-29T00:00:00.000Z' };
    fs.writeFileSync(file, [
      JSON.stringify(ok),
      'not json',
      JSON.stringify({ ...ok, id: 'b', evidence: '' }),
      JSON.stringify({ ...ok, id: 'c', text: 'x'.repeat(5000) }),
      JSON.stringify({ ...ok, id: 'd', tags: [42] }),
    ].join('\n'));
    beto.answer.yes = true;
    expect(await run(['memory', 'pull', '--dir', repo, '--yes'], beto.ctx)).toBe(0);
    expect(beto.out.join('\n')).toMatch(/Skipped 4 malformed/);
    expect((await lessonsOf(beto)).map((l) => l.text)).toEqual(['Valid lesson']);
  });

  it('share fails clearly for an unknown id', async () => {
    expect(await run(['memory', 'share', 'nope', '--dir', repo], ana.ctx)).toBe(1);
    expect(ana.out.join('\n')).toMatch(/not found/);
    expect(fs.existsSync(path.join(repo, TEAM_FILE))).toBe(false);
  });
});

describe('parseTeamLesson', () => {
  it('redacts secrets that someone committed by hand', () => {
    const l = parseTeamLesson(JSON.stringify({
      id: 'x', text: 'token ghp_abcdefghijklmnopqrstuvwxyz0123456789', tags: [], evidence: 'ok', tool: 'cli', createdAt: '2026-11-29T00:00:00.000Z',
    }));
    expect(l?.text).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz0123456789');
  });
});
