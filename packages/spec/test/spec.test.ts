import { describe, it, expect } from 'vitest';
import { parseEvent, createEvent, redactSecrets, isSecretPath, categorize, PROTOCOL_VERSION, type SessionSummary } from '../src/index.js';

const base = { source: { tool: 'claude-code' }, session: { id: 's1' }, agent: { id: 'a1' } };

describe('spec', () => {
  it('creates and parses a valid event', () => {
    const e = createEvent({ ...base, kind: 'step.start', step: { action: 'Read', category: 'read', target: 'a.ts' } });
    expect(parseEvent(e).ok).toBe(true);
  });
  it('maps unknown category to other and keeps unknown kinds and fields', () => {
    const r = parseEvent({ v: '0.1', id: 'x', ts: new Date().toISOString(), ...base, kind: 'future.kind', extra: 1,
      step: { action: 'Foo', category: 'teleport' } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.event.step?.category).toBe('other');
    expect(r.event.kind).toBe('future.kind');
    expect((r.event as Record<string, unknown>).extra).toBe(1);
  });
  it('rejects wrong version', () => {
    expect(parseEvent({ v: '9', id: 'x', ts: new Date().toISOString(), ...base, kind: 'metric' }).ok).toBe(false);
  });
  it('redacts secrets', () => {
    const s = redactSecrets('curl -H "Authorization: Bearer abcdefghijkl123" sk-ant-api03-abcdefghijklmnop API_KEY=hunter2 postgres://u:pw@h/db --password s3cr3t');
    for (const leak of ['abcdefghijkl123', 'sk-ant-api03', 'hunter2', ':pw@', 's3cr3t']) expect(s).not.toContain(leak);
  });
  it('redacts inside created events', () => {
    const e = createEvent({ ...base, kind: 'step.start',
      step: { action: 'Bash', category: 'execute', target: 'echo ghp_abcdefghijklmnopqrstuvwxyz12' } });
    expect(e.step?.target).not.toContain('ghp_');
  });
  it('detects secret paths', () => {
    expect(isSecretPath('/x/.env')).toBe(true);
    expect(isSecretPath('C:\\x\\.env.local')).toBe(true);
    expect(isSecretPath('.env.example')).toBe(false);
    expect(isSecretPath('src/a.ts')).toBe(false);
  });
  it('categorizes tools', () => {
    expect(categorize('Read')).toBe('read');
    expect(categorize('Edit')).toBe('write');
    expect(categorize('Bash')).toBe('execute');
    expect(categorize('Grep')).toBe('search');
    expect(categorize('TodoWrite')).toBe('plan');
    expect(categorize('Zzz')).toBe('other');
  });
});

describe('protocol 0.5: team city', () => {
  const base = () => createEvent({ source: { tool: 'cursor' }, session: { id: 'peer:ana:s1' }, agent: { id: 'peer:ana:main' }, kind: 'step.start' });
  it('reports protocol 0.5', () => {
    expect(PROTOCOL_VERSION).toBe('0.5');
  });
  it('accepts a valid peer handle', () => {
    const r = parseEvent({ ...base(), peer: { handle: 'ana.lópez_2' } });
    expect(r.ok).toBe(true);
  });
  it('rejects empty, too long or unsafe handles', () => {
    for (const handle of ['', 'x'.repeat(41), '<script>', 'a b', 'ana/../x']) {
      expect(parseEvent({ ...base(), peer: { handle } }).ok).toBe(false);
    }
  });
  it('events without peer stay valid (additive change)', () => {
    expect(parseEvent(base()).ok).toBe(true);
  });
  it('SessionSummary.peer is optional', () => {
    const local: SessionSummary = { id: 's1', tool: 'cursor', startedAt: '', lastEventAt: '', eventCount: 0, agents: [] };
    const remote: SessionSummary = { ...local, id: 'peer:ana:s1', peer: 'ana' };
    expect(remote.peer).toBe('ana');
    expect(local.peer).toBeUndefined();
  });
});
