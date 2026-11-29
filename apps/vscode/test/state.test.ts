import { describe, expect, it } from 'vitest';
import * as path from 'node:path';
import { describeApproval, emptyState, reduce, resolveTarget, summarize } from '../src/state.js';
import { approval, ev, session } from './fixtures.js';

describe('state reducer', () => {
  it('starts disconnected', () => {
    expect(summarize(emptyState())).toEqual({ connected: false, agents: 0, pending: 0, level: 'off' });
  });

  it('hello loads sessions, approvals and active files', () => {
    const s = reduce(emptyState(), {
      type: 'hello',
      health: { ok: true, name: 'agentcity-engine', version: '0.1.0', specVersion: '0.1', protocolVersion: '0.2' },
      sessions: [session, { ...session, id: 's2', endedAt: '2026-11-29T10:02:00.000Z' }],
      approvals: [approval],
      recent: [ev('step.start', { step: { action: 'Edit', category: 'write', target: 'src/a.ts' } })],
    });
    expect(summarize(s)).toEqual({ connected: true, agents: 2, pending: 1, level: 'warn' });
    expect([...s.activeFiles.values()][0]?.target).toBe('src/a.ts');
  });

  it('tracks approvals, paused sessions and step end', () => {
    const s = emptyState();
    s.connected = true;
    reduce(s, { type: 'session.update', session });
    reduce(s, { type: 'approval.pending', approval });
    expect(summarize(s).pending).toBe(1);
    reduce(s, { type: 'approval.resolved', requestId: 'r1', decision: 'deny' });
    expect(summarize(s)).toMatchObject({ pending: 0, level: 'ok', agents: 2 });
    reduce(s, { type: 'session.update', session: { ...session, paused: true } });
    expect(summarize(s).agents).toBe(0);
    reduce(s, { type: 'event', event: ev('step.start', { step: { action: 'Read', category: 'read', target: '/repo/b.ts' } }) });
    expect(s.activeFiles.size).toBe(1);
    reduce(s, { type: 'event', event: ev('step.end', { step: { action: 'Read', category: 'read', status: 'ok' } }) });
    expect(s.activeFiles.size).toBe(0);
  });

  it('non-file steps clear the active file for that agent', () => {
    const s = emptyState();
    reduce(s, { type: 'event', event: ev('step.start', { step: { action: 'Edit', category: 'write', target: 'a.ts' } }) });
    reduce(s, { type: 'event', event: ev('step.start', { step: { action: 'Bash', category: 'execute', target: 'ls' } }) });
    expect(s.activeFiles.size).toBe(0);
  });

  it('describes approvals and resolves relative targets', () => {
    expect(describeApproval(approval)).toBe('Bash rm -rf dist');
    expect(resolveTarget('src/a.ts', '/repo', path.posix.join, path.posix.isAbsolute)).toBe('/repo/src/a.ts');
    expect(resolveTarget('C:\\r\\a.ts', 'C:\\r', path.win32.join, path.win32.isAbsolute)).toBe('C:\\r\\a.ts');
  });
});
