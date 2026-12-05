/** `agentcity-diff:` documents: before/after content of a file an agent changed, from GET /sessions/:id/files. */
import * as vscode from 'vscode';
import type { FileChange } from '@agent-city/spec';
import { t } from './i18n.js';

export const DIFF_SCHEME = 'agentcity-diff';
export type Side = 'before' | 'after';
export type DiffRef = { sessionId: string; eventId: string; side: Side; path: string };

/** agentcity-diff:/<path>?session=..&event=..&side=before|after (path keeps the extension for syntax highlighting). */
export function buildDiffUri(ref: DiffRef): vscode.Uri {
  const q = new URLSearchParams({ session: ref.sessionId, event: ref.eventId, side: ref.side }).toString();
  const p = ref.path.replace(/\\/g, '/');
  return vscode.Uri.from({ scheme: DIFF_SCHEME, path: p.startsWith('/') ? p : `/${p}`, query: q });
}

export function parseDiffUri(uri: { path: string; query: string }): DiffRef | undefined {
  const q = new URLSearchParams(uri.query);
  const sessionId = q.get('session');
  const eventId = q.get('event');
  const side = q.get('side');
  if (!sessionId || !eventId || (side !== 'before' && side !== 'after')) return undefined;
  return { sessionId, eventId, side, path: uri.path.replace(/^\//, '') };
}

export function contentFor(change: FileChange | undefined, side: Side): string {
  if (!change) return t('[AgentCity] change not found.');
  if (change.skipped) return t('[AgentCity] content not captured ({0}).', change.skipped);
  const c = side === 'before' ? change.before : change.after;
  if (c === null) {
    if (side === 'before' && change.created) return '';
    if (side === 'after' && change.deleted) return '';
    return t('[AgentCity] content not captured.');
  }
  return c;
}

/** Keeps the latest change per path (files are returned oldest first). */
export function latestPerPath(changes: FileChange[]): FileChange[] {
  const m = new Map<string, FileChange>();
  for (const c of changes) m.set(c.path, c);
  return [...m.values()];
}

/** Net diff per path: first `before` vs last `after`. */
export function netPerPath(changes: FileChange[]): FileChange[] {
  const m = new Map<string, FileChange>();
  for (const c of changes) {
    const prev = m.get(c.path);
    m.set(c.path, prev ? { ...c, before: prev.before, created: prev.created, skipped: prev.skipped ?? c.skipped } : c);
  }
  return [...m.values()];
}

export class DiffContentProvider implements vscode.TextDocumentContentProvider {
  private readonly cache = new Map<string, FileChange[]>();
  private readonly emitter = new vscode.EventEmitter<vscode.Uri>();
  readonly onDidChange = this.emitter.event;

  constructor(private readonly load: (sessionId: string) => Promise<FileChange[]>) {}

  /** Stores fetched changes so documents open without another request. */
  prime(sessionId: string, changes: FileChange[]): void {
    this.cache.set(sessionId, changes);
  }

  async provideTextDocumentContent(uri: vscode.Uri): Promise<string> {
    const ref = parseDiffUri(uri);
    if (!ref) return t('[AgentCity] invalid diff URI.');
    let changes = this.cache.get(ref.sessionId);
    if (!changes) {
      changes = await this.load(ref.sessionId);
      this.cache.set(ref.sessionId, changes);
    }
    const net = netPerPath(changes);
    const change = net.find((c) => c.eventId === ref.eventId && c.path === ref.path) ?? net.find((c) => c.path === ref.path);
    return contentFor(change, ref.side);
  }

  dispose(): void {
    this.emitter.dispose();
  }
}
