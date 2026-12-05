import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createEvent, type AgentEvent } from '@agent-city/spec';
import { AUDIT_ANCHOR_FILE, AUDIT_FILE, csvCell, actorOf, createAuditLog, formatAudit, startEngine, verifyAuditLines, type EngineHandle } from '../src/index.js';

let home: string;
let engine: EngineHandle | undefined;
let base: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-la-'));
});
afterEach(async () => {
  await engine?.close();
  engine = undefined;
  fs.rmSync(home, { recursive: true, force: true });
});

async function boot(forceMemoryStore: boolean, approvalTimeoutMs = 2000): Promise<void> {
  engine = await startEngine({ port: 0, home, forceMemoryStore, approvalTimeoutMs });
  base = `http://127.0.0.1:${engine.port}`;
}
async function req(p: string, method = 'GET', body?: unknown): Promise<{ status: number; json: any; text: string; type: string }> {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json' }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const text = await r.text();
  let json: any;
  try { json = JSON.parse(text); } catch { json = undefined; }
  return { status: r.status, json, text, type: r.headers.get('content-type') ?? '' };
}
const ev = (over: Partial<AgentEvent> = {}): AgentEvent =>
  createEvent({ source: { tool: 'claude-code' }, session: { id: 's1', project: 'demo' }, agent: { id: 'main' }, kind: 'step.start', ...over });
const lessonBody = { text: 'Run migrations before tests', evidence: 'pnpm test: 12 passed', verified: true, tags: ['db'], source: { tool: 'cli' } };

describe.each([false, true])('editable lessons (memory store: %s)', (mem) => {
  it('PATCH edits text/tags/project, keeps evidence, records updatedAt and emits lesson.write edited', async () => {
    await boot(mem);
    const l = (await req('/lessons', 'POST', lessonBody)).json;
    await new Promise((r) => setTimeout(r, 5));
    const r = await req(`/lessons/${l.id}`, 'PATCH', { text: 'Run db migrations first', tags: ['db', 'tests', ' '], project: 'shop' });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ id: l.id, text: 'Run db migrations first', tags: ['db', 'tests'], project: 'shop', evidence: lessonBody.evidence, verified: true, createdAt: l.createdAt });
    expect(r.json.updatedAt > l.updatedAt).toBe(true);
    expect((await req('/lessons?q=migrations')).json[0].text).toBe('Run db migrations first');
    const events: AgentEvent[] = (await req('/sessions/agentcity/events')).json;
    const edited = events.find((e) => e.kind === 'lesson.write' && (e.lesson as any)?.edited === true);
    expect(edited?.lesson).toMatchObject({ id: l.id, text: 'Run db migrations first' });
    // project: null clears it
    expect((await req(`/lessons/${l.id}`, 'PATCH', { project: null })).json.project).toBeUndefined();
  });

  it('PATCH rejects evidence, verified, unknown or empty changes; 404 for unknown ids', async () => {
    await boot(mem);
    const l = (await req('/lessons', 'POST', lessonBody)).json;
    for (const body of [{ evidence: 'x' }, { verified: false }, { score: 9 }, { foo: 1 }, {}, { text: '  ' }, { tags: [1] }, []]) {
      const r = await req(`/lessons/${l.id}`, 'PATCH', body);
      expect(r.status, JSON.stringify(body)).toBe(400);
    }
    expect((await req('/lessons/nope', 'PATCH', { text: 'x' })).status).toBe(404);
    expect((await req('/lessons/nope', 'DELETE')).status).toBe(404);
  });

  it('filters secrets when saving and editing', async () => {
    await boot(mem);
    const token = 'ghp_' + 'a'.repeat(36);
    const l = (await req('/lessons', 'POST', { ...lessonBody, text: `use token ${token}` })).json;
    expect(l.text).not.toContain(token);
    const r = (await req(`/lessons/${l.id}`, 'PATCH', { text: `now with API_KEY=supersecret123 and ${token}`, tags: [token] })).json;
    expect(JSON.stringify(r)).not.toContain(token);
    expect(r.text).not.toContain('supersecret123');
    expect(JSON.stringify((await req('/lessons')).json)).not.toContain(token);
  });

  it('DELETE removes the lesson for real and emits metric lesson.deleted', async () => {
    await boot(mem);
    const l = (await req('/lessons', 'POST', lessonBody)).json;
    expect((await req(`/lessons/${l.id}`, 'DELETE')).json).toEqual({ ok: true });
    expect((await req('/lessons')).json).toEqual([]);
    expect((await req(`/lessons/${l.id}/feedback`, 'POST', { helped: true })).status).toBe(404);
    const events: AgentEvent[] = (await req('/sessions/agentcity/events')).json;
    expect(events.some((e) => e.kind === 'metric' && e.step?.action === 'lesson.deleted' && (e as any).lessonId === l.id)).toBe(true);
  });

  it('lesson deletion survives a restart (sqlite)', async () => {
    await boot(mem);
    const l = (await req('/lessons', 'POST', lessonBody)).json;
    await req(`/lessons/${l.id}`, 'DELETE');
    await engine!.close();
    engine = undefined;
    await boot(mem);
    expect((await req('/lessons')).json).toEqual([]);
  });

  it('CORS preflight allows PATCH and DELETE', async () => {
    await boot(mem);
    const r = await fetch(`${base}/lessons/x`, { method: 'OPTIONS', headers: { origin: `http://127.0.0.1:${engine!.port}` } });
    expect(r.headers.get('access-control-allow-methods')).toContain('PATCH');
    expect(r.headers.get('access-control-allow-methods')).toContain('DELETE');
  });
});

describe.each([false, true])('audit log (memory store: %s)', (mem) => {
  it('records steps, approvals (human vs policy vs auto) and cost, hash-chained', async () => {
    await boot(mem, 300);
    await req('/policies', 'PUT', [
      { id: 'no-rm', target: 'rm -rf', decision: 'deny' },
      { id: 'ask-push', target: 'git push', decision: 'ask' },
    ]);
    await req('/events', 'POST', [
      ev({ kind: 'session.start' }),
      ev({ kind: 'step.end', step: { action: 'Bash', category: 'execute', target: 'curl -H "Authorization: Bearer abcdefghijklmnop1234" x', status: 'ok', costUsd: 0.25 } }),
    ]);
    expect((await req('/hooks/pre-tool', 'POST', { event: ev({ step: { action: 'Bash', category: 'execute', target: 'rm -rf /' } }) })).json.decision).toBe('deny');
    // ask -> a human approves
    const pending = req('/hooks/pre-tool', 'POST', { event: ev({ step: { action: 'Bash', category: 'execute', target: 'git push' } }) });
    let id: string | undefined;
    for (let i = 0; i < 50 && !id; i++) { id = (await req('/approvals')).json[0]?.requestId; if (!id) await new Promise((r) => setTimeout(r, 20)); }
    await req(`/approvals/${id}`, 'POST', { decision: 'allow', by: 'ui' });
    expect((await pending).json.decision).toBe('allow');
    // ask -> nobody answers -> timeout (auto)
    expect((await req('/hooks/pre-tool', 'POST', { event: ev({ step: { action: 'Bash', category: 'execute', target: 'git push -f' } }) })).json.decision).toBe('deny');

    const rows = (await req('/audit')).json as any[];
    expect(rows.map((r) => r.seq)).toEqual(rows.map((_, i) => i + 1));
    expect(rows[0].prevHash).toBe('0'.repeat(64));
    for (let i = 1; i < rows.length; i++) expect(rows[i].prevHash).toBe(rows[i - 1].hash);
    const cost = rows.find((r) => r.costUsd === 0.25);
    expect(cost).toMatchObject({ kind: 'step.end', tool: 'claude-code', agentId: 'main', action: 'Bash', category: 'execute', status: 'ok', sessionId: 's1' });
    expect(cost.target).not.toContain('abcdefghijklmnop1234');
    const results = rows.filter((r) => r.kind === 'approval.result');
    expect(results.map((r) => [r.decision, r.actor])).toEqual([['deny', 'policy'], ['allow', 'human'], ['deny', 'auto']]);
    expect(results[1].decidedBy).toBe('ui');
    expect((await req('/audit/verify')).json).toMatchObject({ ok: true, rows: rows.length, head: rows.at(-1).hash });
  });

  it('filters by session and dates, exports csv and jsonl, rejects bad params', async () => {
    await boot(mem);
    await req('/events', 'POST', [
      ev({ ts: '2026-01-01T10:00:00.000Z', kind: 'session.start' }),
      ev({ ts: '2026-02-01T10:00:00.000Z', session: { id: 's2' }, step: { action: 'Edit', category: 'write', target: '=cmd|"x",y' } }),
    ]);
    expect((await req('/audit?session=s2')).json).toHaveLength(1);
    expect((await req('/audit?from=2026-01-15')).json.map((r: any) => r.sessionId)).toEqual(['s2']);
    expect((await req('/audit?to=2026-01-15T00:00:00Z')).json.map((r: any) => r.sessionId)).toEqual(['s1']);
    const csv = await req('/audit?format=csv');
    expect(csv.type).toContain('text/csv');
    const lines = csv.text.trim().split('\r\n');
    expect(lines[0]).toBe('seq,ts,eventId,sessionId,tool,agentId,kind,action,category,target,status,decision,decidedBy,actor,reason,costUsd,prevHash,hash');
    expect(lines).toHaveLength(3);
    expect(lines[2]).toContain(`"'=cmd|""x"",y"`); // quoted and formula-neutralised
    const jsonl = await req('/audit?format=jsonl');
    expect(jsonl.text.trim().split('\n').map((l) => JSON.parse(l).seq)).toEqual([1, 2]);
    expect((await req('/audit?format=xml')).status).toBe(400);
    expect((await req('/audit?from=yesterday')).status).toBe(400);
  });

  it('verify detects tampering and the log survives restarts', async () => {
    await boot(mem);
    await req('/events', 'POST', [ev({ kind: 'session.start' }), ev({ step: { action: 'Read', category: 'read', target: 'a.ts' } }), ev({ kind: 'session.end' })]);
    await engine!.close();
    engine = undefined;
    await boot(mem);
    await req('/events', 'POST', [ev({ kind: 'session.start', session: { id: 's3' } })]);
    expect((await req('/audit/verify')).json).toMatchObject({ ok: true, rows: 4 });
    const file = path.join(home, AUDIT_FILE);
    const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
    const row = JSON.parse(lines[1]!);
    row.target = 'b.ts';
    lines[1] = JSON.stringify(row);
    fs.writeFileSync(file, lines.join('\n') + '\n');
    expect((await req('/audit/verify')).json).toMatchObject({ ok: false, brokenAt: 2, reason: 'content hash mismatch' });
    lines.splice(1, 1);
    expect(verifyAuditLines(lines)).toMatchObject({ ok: false, brokenAt: 2 });
  });
});

describe('audit helpers', () => {
  it('maps who decided', () => {
    expect([actorOf('policy'), actorOf('agentcity'), actorOf('ui'), actorOf('cli'), actorOf(undefined)]).toEqual(['policy', 'auto', 'human', 'human', undefined]);
  });
  it('backfills a missing log from stored events and json format is an array', () => {
    const log = createAuditLog(home, () => [ev({ kind: 'session.start' }), ev({ kind: 'session.end' })]);
    expect(log.rows()).toHaveLength(2);
    expect(log.verify().ok).toBe(true);
    expect(createAuditLog(home, () => [ev()]).rows()).toHaveLength(2); // existing log is not backfilled again
    expect(JSON.parse(formatAudit(log.rows(), 'json').body)).toHaveLength(2);
    expect(formatAudit([], 'jsonl').body).toBe('');
  });
  const seeded = (): string => {
    const log = createAuditLog(home);
    for (let i = 0; i < 3; i++) log.append(ev());
    expect(log.verify()).toMatchObject({ ok: true, rows: 3 });
    return log.file;
  };
  it('corrupt last line: brokenAt is its seq', () => {
    const file = seeded();
    fs.appendFileSync(file, '{"seq":4,"bro\n');
    expect(createAuditLog(home).verify()).toMatchObject({ ok: false, brokenAt: 4, reason: 'invalid JSON' });
  });
  it('deleted log with an anchor: no backfill, log truncated, sticky after new appends', () => {
    const file = seeded();
    fs.rmSync(file);
    const log = createAuditLog(home, () => [ev(), ev()]);
    expect(log.rows()).toHaveLength(0);
    expect(log.verify()).toMatchObject({ ok: false, reason: 'log truncated', brokenAt: 1 });
    log.append(ev());
    expect(createAuditLog(home).verify()).toMatchObject({ ok: false, reason: 'log truncated' });
  });
  it('shorter log than the anchor is truncation', () => {
    const file = seeded();
    const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
    fs.writeFileSync(file, lines.slice(0, 2).join('\n') + '\n');
    expect(createAuditLog(home).verify()).toMatchObject({ ok: false, reason: 'log truncated', brokenAt: 3 });
  });
  it('anchor with a different head: anchor mismatch', () => {
    seeded();
    fs.writeFileSync(path.join(home, AUDIT_ANCHOR_FILE), JSON.stringify({ seq: 3, head: 'f'.repeat(64) }));
    expect(createAuditLog(home).verify()).toMatchObject({ ok: false, reason: 'anchor mismatch', brokenAt: 3 });
  });
  it('csvCell neutralizes formula prefixes', () => {
    for (const c of ['=', '+', '-', '@']) expect(csvCell(`${c}cmd|calc`)).toBe(`'${c}cmd|calc`);
    expect(csvCell('=1,2')).toBe(`"'=1,2"`);
    expect(csvCell('a.ts')).toBe('a.ts');
  });
});
