import type { Checkpoint, FileChange, ForkResult, IntegrationConfig, IntegrationId, IntegrationStatus, RewindResult } from '@agent-city/spec';
import { redactSecrets } from '@agent-city/spec';
import { EngineError, getCurrentClient, type EngineClient, type ShareGithubResult } from './connection.js';
import { agentCityStore, type AgentCityStore } from './store.js';

type Deps = { store?: AgentCityStore; client?: EngineClient };
const deps = (d: Deps) => ({ store: d.store ?? agentCityStore, client: d.client ?? getCurrentClient() });

export const INTEGRATION_IDS: IntegrationId[] = ['github', 'slack', 'otel'];

/** Off and unconfigured: what we show before the engine answers (or when it does not support integrations). */
export function defaultIntegrations(): IntegrationStatus[] {
  return INTEGRATION_IDS.map((id) => ({ id, enabled: false, configured: false }));
}

/** Defence in depth: never show content that still contains secrets. */
function safeFile(f: FileChange): FileChange {
  const clean = (s: string | null) => (s === null ? null : redactSecrets(s));
  const before = clean(f.before);
  const after = clean(f.after);
  if (before !== f.before || after !== f.after) return { ...f, before: null, after: null, skipped: 'secret' };
  return f;
}

/** GET /sessions/:id/files into the store. Never throws. */
export async function refreshFiles(sessionId: string, d: Deps = {}): Promise<void> {
  const { store, client } = deps(d);
  if (!client?.listFiles) { store.getState().setFiles(sessionId, store.getState().files[sessionId] ?? [], 'error'); return; }
  if (!store.getState().files[sessionId]) store.getState().setFilesStatus(sessionId, 'loading');
  try {
    const list = await client.listFiles(sessionId);
    store.getState().setFiles(sessionId, Array.isArray(list) ? list.map(safeFile) : [], 'ready');
  } catch {
    store.getState().setFilesStatus(sessionId, 'error');
  }
}

/** GET /sessions/:id/checkpoints into the store. Never throws. */
export async function refreshCheckpoints(sessionId: string, d: Deps = {}): Promise<void> {
  const { store, client } = deps(d);
  if (!client?.listCheckpoints) return;
  try {
    const list = await client.listCheckpoints(sessionId);
    store.getState().setCheckpoints(sessionId, Array.isArray(list) ? list : []);
  } catch {
    /* keep what we have */
  }
}

export type ActionResult<T> = { ok: true; value: T } | { ok: false; status?: number; error: string; unavailable?: boolean };

async function attempt<T>(fn: (() => Promise<T>) | undefined): Promise<ActionResult<T>> {
  if (!fn) return { ok: false, error: 'not available', unavailable: true };
  try {
    return { ok: true, value: await fn() };
  } catch (e) {
    const status = e instanceof EngineError ? e.status : undefined;
    return { ok: false, status, error: e instanceof Error ? e.message : String(e), unavailable: status === 404 };
  }
}

/** Files that rewinding to `cp` will change: the checkpoint files plus everything written after it. */
export function filesAffectedByRewind(cp: Checkpoint, all: Checkpoint[], files: FileChange[] = []): string[] {
  const out = new Set(cp.files);
  for (const c of all) if (c.ts >= cp.ts) for (const f of c.files) out.add(f);
  for (const f of files) if (f.ts >= cp.ts) out.add(f.path);
  return [...out].sort();
}

/** POST /sessions/:id/rewind. The caller must have paused the session (the engine answers 409 otherwise). */
export async function rewindSession(sessionId: string, checkpointId: string, d: Deps = {}): Promise<ActionResult<RewindResult>> {
  const { client } = deps(d);
  const r = await attempt(client?.rewind && (() => client.rewind!(sessionId, { checkpointId })));
  if (r.ok) void refreshFiles(sessionId, d);
  return r;
}

/** POST /sessions/:id/fork. 409 when the project is not a git repository. */
export async function forkSession(sessionId: string, checkpointId: string, name?: string, d: Deps = {}): Promise<ActionResult<ForkResult>> {
  const { client } = deps(d);
  return attempt(client?.fork && (() => client.fork!(sessionId, { checkpointId, ...(name ? { name } : {}) })));
}

/** GET /integrations. Falls back to "all off" so the settings screen always renders. */
export async function refreshIntegrations(d: Deps = {}): Promise<void> {
  const { store, client } = deps(d);
  if (!client?.listIntegrations) { store.getState().setIntegrations(defaultIntegrations(), 'error'); return; }
  store.getState().setIntegrationsStatus('loading');
  try {
    const list = await client.listIntegrations();
    const byId = new Map((Array.isArray(list) ? list : []).map((i) => [i.id, i]));
    store.getState().setIntegrations(INTEGRATION_IDS.map((id) => byId.get(id) ?? { id, enabled: false, configured: false }), 'ready');
  } catch {
    store.getState().setIntegrations(defaultIntegrations(), 'error');
  }
}

export async function saveIntegration(id: IntegrationId, config: IntegrationConfig, d: Deps = {}): Promise<ActionResult<IntegrationStatus>> {
  const { store, client } = deps(d);
  const r = await attempt(client?.putIntegration && (() => client.putIntegration!(id, config)));
  if (r.ok) store.getState().upsertIntegration(r.value);
  return r;
}

export async function exportSessionOtel(sessionId: string, endpoint?: string, d: Deps = {}): Promise<ActionResult<{ spans: number }>> {
  const { client } = deps(d);
  return attempt(client?.exportOtel && (() => client.exportOtel!(sessionId, endpoint)));
}

export async function shareSessionGithub(sessionId: string, pr: number, d: Deps = {}): Promise<ActionResult<ShareGithubResult>> {
  const { client } = deps(d);
  if (!Number.isInteger(pr) || pr <= 0) return { ok: false, error: 'invalid PR number' };
  return attempt(client?.shareGithub && (() => client.shareGithub!(sessionId, { pr })));
}

/** True when the integration is switched on and has a target. */
export const integrationActive = (list: IntegrationStatus[], id: IntegrationId): boolean =>
  list.some((i) => i.id === id && i.enabled);
