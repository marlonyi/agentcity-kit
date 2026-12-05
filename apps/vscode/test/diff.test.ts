import { describe, expect, it, vi } from 'vitest';
import type { FileChange } from '@agent-city/spec';
import { DiffContentProvider, buildDiffUri, contentFor, netPerPath, parseDiffUri } from '../src/diff.js';
import type { Uri } from 'vscode';

const fc = (over: Partial<FileChange>): FileChange => ({
  path: 'src/cart.ts', eventId: 'e1', ts: '2026-11-29T10:00:00.000Z', action: 'Edit', agentId: 'main',
  before: 'a', after: 'b', created: false, deleted: false, ...over,
});

describe('diff provider', () => {
  it('round-trips URIs (also Windows separators)', () => {
    const u = buildDiffUri({ sessionId: 's 1', eventId: 'e1', side: 'before', path: 'src\\cart.ts' });
    expect(u.scheme).toBe('agentcity-diff');
    expect(parseDiffUri(u)).toEqual({ sessionId: 's 1', eventId: 'e1', side: 'before', path: 'src/cart.ts' });
    expect(parseDiffUri({ path: '/x', query: 'side=left' })).toBeUndefined();
  });

  it('content handles created, deleted and skipped files', () => {
    expect(contentFor(fc({ before: null, created: true }), 'before')).toBe('');
    expect(contentFor(fc({ after: null, deleted: true }), 'after')).toBe('');
    expect(contentFor(fc({ skipped: 'secret', before: null, after: null }), 'after')).toContain('secret');
    expect(contentFor(undefined, 'after')).toContain('not found');
  });

  it('net diff uses first before and last after', () => {
    const net = netPerPath([fc({ before: 'v0', after: 'v1' }), fc({ eventId: 'e2', before: 'v1', after: 'v2' }), fc({ path: 'b.ts' })]);
    expect(net).toHaveLength(2);
    expect(net[0]).toMatchObject({ before: 'v0', after: 'v2', eventId: 'e2' });
  });

  it('loads once per session and serves both sides', async () => {
    const load = vi.fn(async () => [fc({ before: 'old', after: 'new' })]);
    const p = new DiffContentProvider(load);
    const mk = (side: 'before' | 'after') => buildDiffUri({ sessionId: 's1', eventId: 'e1', side, path: 'src/cart.ts' }) as unknown as Uri;
    expect(await p.provideTextDocumentContent(mk('before'))).toBe('old');
    expect(await p.provideTextDocumentContent(mk('after'))).toBe('new');
    expect(load).toHaveBeenCalledTimes(1);
  });
});
