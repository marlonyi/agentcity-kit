import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import {
  APPROVAL_TIMEOUT_MS, DEFAULT_HOST, PROTOCOL_VERSION, DEFAULT_PORT, SPEC_VERSION, createEvent, newId, parseEvent, redactDeep,
  type AgentEvent, type ApprovalDecision, type ClientMessage, type ControlCommand, type HealthResponse, type Lesson,
  type LessonInput, type PendingApproval, type PlanNode, type PreToolResponse, type ServerMessage, type SessionSummary, type SessionUsage,
} from '@agent-city/spec';
import { agentcityHome } from './paths.js';
import { createPolicyEngine, isPolicyArray, loadPolicies, savePolicies } from './policies.js';
import { loadPacks, type LoadedPacks } from './packs.js';
import { createStore, type Store } from './store.js';
import { createSnapshotter } from './snapshots.js';
import { createTimeTravelRoutes } from './timetravel.js';
import { auditRoute, createAuditLog } from './audit.js';
import { createLessonRoutes } from './lessons.js';
import { sealEvidence, verifyFromEvents } from './verify.js';
import { ARCHIVED, createLearner } from './learning.js';
import { createEventUsageTracker, createUsageReader, safeTranscriptPath } from './usage.js';
import { createSubagentCorrelator } from './subagents.js';
import { createLoopGuard } from './loops.js';
import { budgetDenial, createBudgetMeter, readBudgetConfig, writeBudget } from './budget.js';
import { createIntegrations, type IntegrationDeps } from './integrations/index.js';
import { startMobileApprovals, type MobileHandle, type MobileOptions } from './mobile.js';
import { startSlackApprovals, validateSlackOptions, type SlackApprovals, type SlackApprovalsOptions, type SlackDeps } from './slack.js';
import { startSync, type SyncDeps, type SyncHandle, type SyncOptions } from './sync.js';
import { followPeer, startTeamShare, type PeerFollower, type TeamPeer, type TeamShareHandle, type TeamShareOptions } from './team.js';

export const ENGINE_VERSION = '0.2.0';
const MAX_BODY = 5 * 1024 * 1024;
const RECENT = 200;
const MAX_PEER_SESSIONS = 200;
const MAX_PEER_AGENTS = 50;
const MAX_PEER_HANDLES = 100;
const MAX_PEER_SESSIONS_TOTAL = 1_000;

export type EngineOptions = {
  port?: number;
  home?: string;
  approvalTimeoutMs?: number;
  staticDir?: string;
  /** Testing aid: skip SQLite and use the in-memory store. */
  forceMemoryStore?: boolean;
  /** Testing aid for opt-in integrations (fetch, GitHub API base, token resolver). */
  integrations?: IntegrationDeps;
  /** Opt-in phone approval page on the local network (off by default). */
  mobile?: MobileOptions | boolean;
  /** Team city (opt-in): share a reduced stream on the LAN and/or follow teammates' streams. */
  team?: { share?: TeamShareOptions | boolean; peers?: TeamPeer[] };
  /** Approve or deny from Slack through Socket Mode (opt-in; outbound connection only). */
  slack?: SlackApprovalsOptions;
  /** Testing aid for Slack (fetch, API base, WebSocket factory). */
  slackDeps?: SlackDeps;
  /** Sync with a self-hosted team server (opt-in; `agentcity sync join`). */
  sync?: SyncOptions;
  syncDeps?: SyncDeps;
};
export type EngineHandle = {
  port: number; storeKind: 'sqlite' | 'memory'; mobile?: MobileHandle; team?: TeamShareHandle; close(): Promise<void>;
};

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const LOCK_FILE = 'engine.lock';

/** Another live engine already owns this home directory. */
export class EngineLockedError extends Error {
  readonly code = 'ENGINE_LOCKED';
  constructor(public pid: number, public lockPort: number | undefined, public home: string) {
    super(`otro engine ya usa este directorio (pid ${pid}, puerto ${lockPort ?? '?'}): ${home}`);
  }
}

const pidAlive = (pid: number): boolean => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'; // exists but not ours
  }
};

/** Creates ~/.agentcity/engine.lock with 'wx'; replaces it if its pid is dead. Returns an updater and a releaser. */
function acquireLock(home: string, port: number): { setPort(p: number): void; release(): void } {
  const file = path.join(home, LOCK_FILE);
  fs.mkdirSync(home, { recursive: true });
  const body = (p: number): string => JSON.stringify({ pid: process.pid, port: p, startedAt: new Date().toISOString() });
  for (let attempt = 0; ; attempt++) {
    try {
      fs.writeFileSync(file, body(port), { flag: 'wx' });
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST' || attempt > 2) throw e;
      let cur: { pid?: number; port?: number } = {};
      try {
        cur = JSON.parse(fs.readFileSync(file, 'utf8')) as typeof cur;
      } catch {
        // unreadable lock: treat as stale
      }
      if (typeof cur.pid === 'number' && cur.pid !== process.pid && pidAlive(cur.pid)) throw new EngineLockedError(cur.pid, cur.port, home);
      if (cur.pid === process.pid) throw new EngineLockedError(cur.pid, cur.port, home);
      try {
        fs.unlinkSync(file); // stale lock
      } catch {
        // raced with another remover
      }
    }
  }
  let released = false;
  return {
    setPort(p) {
      try {
        fs.writeFileSync(file, body(p));
      } catch {
        // best effort
      }
    },
    release() {
      if (released) return;
      released = true;
      try {
        const cur = JSON.parse(fs.readFileSync(file, 'utf8')) as { pid?: number };
        if (cur.pid === process.pid) fs.unlinkSync(file);
      } catch {
        // already gone
      }
    },
  };
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const DEV_ORIGINS = ['http://localhost:3000', 'http://127.0.0.1:3000'];

/** Origins allowed for CORS/WS: the engine's own port, AGENTCITY_ALLOWED_ORIGINS and, outside production, Next dev. */
function allowedOrigins(port: number): Set<string> {
  const set = new Set<string>();
  for (const h of LOCAL_HOSTS) for (const proto of ['http', 'https']) set.add(`${proto}://${h}:${port}`);
  if (process.env.NODE_ENV !== 'production') for (const o of DEV_ORIGINS) set.add(o);
  for (const o of (process.env.AGENTCITY_ALLOWED_ORIGINS ?? '').split(',')) {
    const t = o.trim().replace(/\/+$/, '').toLowerCase();
    if (t) set.add(t);
  }
  return set;
}

const escapeRe = (x: string): string => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const MIN_LABEL_MATCH = 8;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.map': 'application/json',
};

type Pending = { approval: PendingApproval; resolve: (d: ApprovalDecision) => void; timer: NodeJS.Timeout };
type Waiter = { resolve: (resumed: boolean) => void; timer?: NodeJS.Timeout };
const CLIENT_GONE = 'client disconnected';
const EXPLICIT_REASON = 'the agent explicitly requested human approval';

export async function startEngine(opts: EngineOptions = {}): Promise<EngineHandle> {
  const home = agentcityHome(opts.home);
  const timeoutMs = opts.approvalTimeoutMs ?? APPROVAL_TIMEOUT_MS;
  const port = opts.port ?? (Number(process.env.AGENTCITY_PORT) || DEFAULT_PORT);
  const lock = acquireLock(home, port);
  try {
    return await startLocked(opts, home, timeoutMs, port, lock);
  } catch (err) {
    lock.release();
    throw err;
  }
}

async function startLocked(
  opts: EngineOptions, home: string, timeoutMs: number, port: number, lock: { setPort(p: number): void; release(): void },
): Promise<EngineHandle> {
  const store: Store = createStore(home, { forceMemory: opts.forceMemoryStore });
  const snapshots = createSnapshotter(home, { forceMemory: opts.forceMemoryStore });
  const audit = createAuditLog(home, () => store.allEvents()); // append-only, hash-chained (~/.agentcity/audit.jsonl)
  const policies = createPolicyEngine(loadPolicies(home));
  // Marketplace packs can only tighten. The user's policies decide first, except a catch-all `allow` (no action,
  // category or target, like the default `default-allow`): that one is "no opinion", so packs get their say before it.
  let packs: LoadedPacks = loadPacks(home);
  const packPolicies = createPolicyEngine(packs.policies);
  const isCatchAllAllow = (id: string | undefined): boolean => {
    const p = id ? policies.list().find((x) => x.id === id) : undefined;
    return !!p && p.decision === 'allow' && !p.action && !p.category && !p.target;
  };
  const evaluatePolicies = (ev: AgentEvent): { decision: 'allow' | 'deny' | 'ask'; policyId?: string } => {
    const own = policies.evaluate(ev);
    if (own.policyId && !isCatchAllAllow(own.policyId)) return own;
    const fromPack = packPolicies.evaluate(ev);
    return fromPack.policyId ? fromPack : own;
  };
  let boundPort = 0;
  const integrations = createIntegrations({ home, port: () => boundPort, sessionEvents: (id) => store.sessionEvents(id) }, opts.integrations);
  const health: HealthResponse = { ok: true, name: 'agentcity-engine', version: ENGINE_VERSION, specVersion: SPEC_VERSION, protocolVersion: PROTOCOL_VERSION };

  const sessions = new Map<string, SessionSummary>(store.sessions().map((s) => [s.id, { ...s, paused: false }]));
  const recent: AgentEvent[] = store.recent(RECENT);
  // Team city: teammates' sessions and events live only in memory (never stored, audited or policy-checked).
  let teamShare: TeamShareHandle | undefined;
  let slack: SlackApprovals | undefined;
  let sync: SyncHandle | undefined;
  const followers: PeerFollower[] = [];
  const peerSessions = new Map<string, SessionSummary>();
  const peerRecent: AgentEvent[] = [];
  const pending = new Map<string, Pending>();
  const paused = new Set<string>();
  const pauseWaiters = new Map<string, Set<Waiter>>();
  const pruned = new Map<string, PlanNode[]>();
  const clients = new Set<WebSocket>();
  let origins = new Set<string>();
  const originOk = (o: string | undefined): boolean => !o || origins.has(o.toLowerCase());

  const broadcast = (msg: ServerMessage): void => {
    const data = JSON.stringify(msg);
    for (const c of clients) if (c.readyState === WebSocket.OPEN) c.send(data);
  };

  const publishSession = (s: SessionSummary): void => {
    s.paused = paused.has(s.id);
    store.upsertSession(s);
    broadcast({ type: 'session.update', session: { ...s, agents: [...s.agents] } });
  };

  // Live token usage per agent/model (protocol 0.6): Claude/Antigravity transcripts + universal event usage (Proxy, OpenAI, Gemini, MCP, SDK).
  const usageReader = createUsageReader();
  const eventUsage = createEventUsageTracker();
  const budgetMeter = createBudgetMeter();
  const subagents = createSubagentCorrelator();
  const transcriptOf = new Map<string, Map<string, string>>();
  const usageTimers = new Map<string, NodeJS.Timeout>();
  const USAGE_THROTTLE_MS = 1500;
  const applyBudgetToUsage = (s: SessionSummary, usage: SessionUsage): SessionUsage => {
    const b = readBudgetConfig(home);
    if (b) {
      usage.budget = b.sessionTokens;
      usage.budgetUsed = budgetMeter.used(s.id, s.startedAt, usage.total, b);
    }
    return usage;
  };
  const mergeTranscriptUsages = (entries: Map<string, string>): SessionUsage | undefined => {
    const list = [...entries.entries()];
    if (list.length === 1) {
      const [agentId, tp] = list[0]!;
      const u = usageReader.session(tp);
      if (!u) return undefined;
      if (agentId !== 'main') {
        return {
          ...u,
          agents: u.agents.map((a) => (a.agentId === 'main' ? { ...a, agentId } : a)),
        };
      }
      return u;
    }
    const byTier: SessionUsage['byTier'] = {};
    const agentMap = new Map<string, SessionUsage['agents'][number]>();
    let total = 0;
    let updatedAt = '';
    for (const [agentId, tp] of list) {
      const u = usageReader.session(tp);
      if (!u) continue;
      total += u.total;
      if (u.updatedAt > updatedAt) updatedAt = u.updatedAt;
      for (const [tier, n] of Object.entries(u.byTier) as [keyof SessionUsage['byTier'], number | undefined][]) {
        if (n) byTier[tier] = (byTier[tier] ?? 0) + n;
      }
      for (const a of u.agents) {
        const targetId = a.agentId === 'main' && agentId !== 'main' ? agentId : a.agentId;
        const cur = agentMap.get(targetId);
        if (cur) {
          cur.tokens += a.tokens;
          cur.input += a.input;
          cur.output += a.output;
          cur.cacheWrite += a.cacheWrite;
          cur.cacheRead += a.cacheRead;
        } else {
          agentMap.set(targetId, { ...a, agentId: targetId });
        }
      }
    }
    if (agentMap.size === 0) return undefined;
    return { total, byTier, agents: [...agentMap.values()], updatedAt: updatedAt || new Date().toISOString() };
  };
  const refreshUsage = (sessionId: string): void => {
    usageTimers.delete(sessionId);
    const entries = transcriptOf.get(sessionId);
    const s = sessions.get(sessionId);
    if (!entries || entries.size === 0 || !s) return;
    const usage = mergeTranscriptUsages(entries);
    if (usage) applyBudgetToUsage(s, usage);
    if (!usage || (usage.total === s.usage?.total && usage.budget === s.usage?.budget && usage.budgetUsed === s.usage?.budgetUsed)) return;
    s.usage = usage;
    publishSession(s);
  };
  const scheduleUsage = (ev: AgentEvent): void => {
    const tp = safeTranscriptPath((ev as { transcriptPath?: unknown }).transcriptPath);
    if (tp) {
      let map = transcriptOf.get(ev.session.id);
      if (!map) {
        map = new Map();
        transcriptOf.set(ev.session.id, map);
      }
      map.set(ev.agent.id, tp);
    }
    if (transcriptOf.has(ev.session.id)) {
      if (usageTimers.has(ev.session.id)) return;
      const t = setTimeout(() => { try { refreshUsage(ev.session.id); } catch { /* never break ingest */ } }, USAGE_THROTTLE_MS);
      t.unref?.();
      usageTimers.set(ev.session.id, t);
      return;
    }
    const evUsage = eventUsage.record(ev);
    const s = sessions.get(ev.session.id);
    if (evUsage && s) {
      s.usage = applyBudgetToUsage(s, evUsage);
      publishSession(s);
    }
  };

  const updateSession = (ev: AgentEvent): void => {
    let s = sessions.get(ev.session.id);
    if (!s) {
      s = { id: ev.session.id, tool: ev.source.tool, startedAt: ev.ts, lastEventAt: ev.ts, eventCount: 0, agents: [] };
      sessions.set(s.id, s);
    }
    s.eventCount += 1;
    if (ev.ts > s.lastEventAt) s.lastEventAt = ev.ts;
    if (ev.ts < s.startedAt) s.startedAt = ev.ts;
    if (ev.session.project) s.project = ev.session.project;
    if (ev.session.cwd) s.cwd = ev.session.cwd;
    if (!s.agents.includes(ev.agent.id)) s.agents.push(ev.agent.id);
    if (ev.kind === 'session.end') {
      s.endedAt = ev.ts;
    } else if (
      s.endedAt &&
      (ev.kind === 'session.start' || ev.kind === 'step.start' || ev.kind === 'step.end' || ev.kind === 'agent.spawn') &&
      ev.ts > s.endedAt
    ) {
      delete s.endedAt;
    }
    publishSession(s);
    scheduleUsage(ev);
  };

  /** Validates, redacts, stores and broadcasts. Returns the event or null if invalid. Never throws. */
  const ingest = (raw: unknown): AgentEvent | null => {
    const r = parseEvent(raw);
    if (!r.ok) return null;
    // `peer` and the peer: id namespace belong to events received from teammates only (team.ts), never to local ones.
    if (r.event.session.id.startsWith('peer:') || r.event.agent.id.startsWith('peer:')) return null;
    const local: AgentEvent = { ...r.event };
    delete local.peer;
    const ev = subagents.correlate(redactDeep(local), new Set(sessions.keys()));
    try {
      if (!store.addEvent(ev)) return ev; // duplicate id: already known
      learner.onEvent(ev); // scoring, proposals, transcripts (never throws)
      loopGuard.onEvent(ev);
      audit.append(ev);
      recent.push(ev);
      if (recent.length > RECENT) recent.splice(0, recent.length - RECENT);
      updateSession(ev);
      snapshots.onEvent(ev, sessions.get(ev.session.id)?.cwd); // before/after file snapshots (never throws)
      broadcast({ type: 'event', event: ev });
      teamShare?.publish(ev);
      sync?.publish(ev);
    } catch {
      return null;
    }
    return ev;
  };

  /** A teammate's event (already reduced, namespaced and tagged by team.ts): show it, keep nothing. */
  const ingestPeer = (ev: AgentEvent): void => {
    let s = peerSessions.get(ev.session.id);
    if (!s) {
      // Global bounds (whatever the source): at most MAX_PEER_HANDLES teammates and MAX_PEER_SESSIONS_TOTAL sessions.
      const handles = new Set([...peerSessions.values()].map((x) => x.peer));
      if (!handles.has(ev.peer!.handle) && handles.size >= MAX_PEER_HANDLES) return;
      if (peerSessions.size >= MAX_PEER_SESSIONS_TOTAL) {
        const oldest = [...peerSessions.values()].reduce((a, b) => (a.lastEventAt <= b.lastEventAt ? a : b));
        peerSessions.delete(oldest.id);
      }
      // Bounded per teammate: drop their least recently active session first.
      const mine = [...peerSessions.values()].filter((x) => x.peer === ev.peer!.handle);
      if (mine.length >= MAX_PEER_SESSIONS) {
        const oldest = mine.reduce((a, b) => (a.lastEventAt <= b.lastEventAt ? a : b));
        peerSessions.delete(oldest.id);
      }
      s = { id: ev.session.id, tool: ev.source.tool, startedAt: ev.ts, lastEventAt: ev.ts, eventCount: 0, agents: [], peer: ev.peer!.handle };
      peerSessions.set(s.id, s);
    }
    s.eventCount += 1;
    if (ev.ts > s.lastEventAt) s.lastEventAt = ev.ts;
    if (ev.session.project) s.project = ev.session.project;
    if (!s.agents.includes(ev.agent.id)) {
      if (s.agents.length >= MAX_PEER_AGENTS) return; // a session with this many agents is not a real one
      s.agents.push(ev.agent.id);
    }
    if (ev.kind === 'session.end') {
      s.endedAt = ev.ts;
    } else if (
      s.endedAt &&
      (ev.kind === 'session.start' || ev.kind === 'step.start' || ev.kind === 'step.end' || ev.kind === 'agent.spawn') &&
      ev.ts > s.endedAt
    ) {
      delete s.endedAt;
    }
    peerRecent.push(ev);
    if (peerRecent.length > RECENT) peerRecent.splice(0, peerRecent.length - RECENT);
    broadcast({ type: 'session.update', session: { ...s, agents: [...s.agents] } });
    broadcast({ type: 'event', event: ev });
  };

  const engineEvent = (base: AgentEvent, kind: string, extra: Partial<AgentEvent>): AgentEvent | null =>
    ingest(createEvent({ source: { tool: 'agentcity' }, session: base.session, agent: base.agent, kind, ...extra }));

  const decide = (requestId: string, d: ApprovalDecision): boolean => {
    const p = pending.get(requestId);
    if (!p || !d || (d.decision !== 'allow' && d.decision !== 'deny')) return false;
    pending.delete(requestId);
    clearTimeout(p.timer);
    p.resolve(d);
    return true;
  };

  const waitForResume = (sessionId: string, ms: number, signal?: AbortSignal): Promise<boolean> =>
    new Promise((resolve) => {
      if (ms <= 0 || signal?.aborted) return resolve(false);
      let set = pauseWaiters.get(sessionId);
      if (!set) {
        set = new Set();
        pauseWaiters.set(sessionId, set);
      }
      const owner = set;
      const w: Waiter = {
        resolve: (ok) => {
          owner.delete(w);
          clearTimeout(w.timer);
          signal?.removeEventListener('abort', onAbort);
          resolve(ok);
        },
      };
      const onAbort = (): void => w.resolve(false);
      w.timer = setTimeout(() => w.resolve(false), ms);
      signal?.addEventListener('abort', onAbort, { once: true });
      owner.add(w);
    });

  const control = (sessionId: string, cmd: ControlCommand): void => {
    if (cmd.type === 'pause') paused.add(sessionId);
    else if (cmd.type === 'resume') {
      paused.delete(sessionId);
      for (const w of [...(pauseWaiters.get(sessionId) ?? [])]) w.resolve(true);
    } else if (cmd.type === 'prune') {
      if (typeof cmd.nodeId !== 'string') throw new HttpError(400, 'nodeId required');
      const last = [...store.sessionEvents(sessionId)].reverse().find((e) => e.kind === 'plan.update' && e.plan);
      if (!last?.plan) throw new HttpError(404, 'no plan for session');
      if (!last.plan.nodes.some((n) => n.id === cmd.nodeId)) throw new HttpError(404, 'node not found');
      const ids = new Set([cmd.nodeId]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const n of last.plan.nodes) {
          if (n.parentId && ids.has(n.parentId) && !ids.has(n.id)) {
            ids.add(n.id);
            grew = true;
          }
        }
      }
      const nodes = last.plan.nodes.map((n) => (ids.has(n.id) ? { ...n, state: 'pruned' as const } : n));
      const prev = (pruned.get(sessionId) ?? []).filter((n) => !ids.has(n.id));
      pruned.set(sessionId, [...prev, ...nodes.filter((n) => ids.has(n.id))]);
      engineEvent(last, 'plan.update', { plan: { nodes } });
    } else throw new HttpError(400, 'unknown command');
    const s = sessions.get(sessionId);
    if (s) publishSession(s);
  };

  const prunedMatch = (ev: AgentEvent): PlanNode | undefined => {
    const nodes = pruned.get(ev.session.id);
    if (!nodes?.length || !ev.step) return undefined;
    const hay = `${ev.step.target ?? ''} ${ev.step.summary ?? ''}`;
    const planNodeId = (ev.step as Record<string, unknown>).planNodeId;
    return nodes.find((n) => {
      if (typeof planNodeId === 'string' && n.id === planNodeId) return true;
      const label = n.label.trim();
      if (label.length < MIN_LABEL_MATCH) return false;
      return new RegExp(`(^|[^\\p{L}\\p{N}_])${escapeRe(label)}($|[^\\p{L}\\p{N}_])`, 'iu').test(hay);
    });
  };

  const preTool = async (body: unknown, signal?: AbortSignal): Promise<PreToolResponse> => {
    const deadline = Date.now() + timeoutMs; // single deadline for pause + approval
    const wrapped = body && typeof body === 'object' && 'event' in body;
    const raw = wrapped ? (body as { event: unknown }).event : body;
    const requireHuman = wrapped && (body as { requireHuman?: unknown }).requireHuman === true;
    const ev = ingest(raw);
    if (!ev) throw new HttpError(400, 'invalid event');
    const finish = (decision: 'allow' | 'deny', requestId: string, reason?: string, by?: string, policyId?: string): PreToolResponse => {
      if (decision === 'deny') snapshots.discard(ev.id); // the write never happened
      engineEvent(ev, 'approval.result', { approval: { requestId, decision, ...(by ? { by } : {}), ...(reason ? { reason } : {}) } });
      return { decision, requestId, ...(reason ? { reason } : {}), ...(policyId ? { policyId } : {}) };
    };
    if (paused.has(ev.session.id)) {
      const resumed = await waitForResume(ev.session.id, deadline - Date.now(), signal);
      if (!resumed) return finish('deny', newId(), signal?.aborted ? CLIENT_GONE : 'timeout', 'agentcity');
    }
    const node = prunedMatch(ev);
    if (node) return finish('deny', newId(), `pruned: ${node.label}`, 'agentcity');
    const b = readBudgetConfig(home);
    const sess = sessions.get(ev.session.id);
    const used = b && sess?.usage ? budgetMeter.used(sess.id, sess.startedAt, sess.usage.total, b) : 0;
    if (b && used >= b.sessionTokens) return finish('deny', newId(), budgetDenial(used, b.sessionTokens), 'agentcity', 'budget');
    const loop = loopGuard.check(ev);
    if (loop) return finish('deny', newId(), loop, 'agentcity', 'loop-guard');
    const evaluated = evaluatePolicies(ev);
    const policyId = evaluated.policyId;
    // Protocol 0.4: an explicit approval request turns a policy 'allow' into 'ask'; 'deny' still denies.
    const decision = requireHuman && evaluated.decision === 'allow' ? 'ask' : evaluated.decision;
    if (decision === 'allow') return { decision: 'allow', ...(policyId ? { policyId } : {}) };
    if (decision === 'deny') return finish('deny', newId(), `policy: ${policyId ?? 'deny'}`, 'policy', policyId);
    if (signal?.aborted) return finish('deny', newId(), CLIENT_GONE, 'agentcity', policyId);
    const remaining = deadline - Date.now();
    if (remaining <= 0) return finish('deny', newId(), 'timeout', 'agentcity', policyId);
    const requestId = newId();
    const onAbort = (): void => void decide(requestId, { decision: 'deny', by: 'agentcity', reason: CLIENT_GONE });
    const approval: PendingApproval = {
      requestId, event: ev, createdAt: new Date().toISOString(), ...(policyId ? { policyId } : {}),
      ...(requireHuman ? { reason: EXPLICIT_REASON } : {}),
    };
    const d = await new Promise<ApprovalDecision>((resolve) => {
      pending.set(requestId, {
        approval,
        resolve,
        timer: setTimeout(() => decide(requestId, { decision: 'deny', by: 'agentcity', reason: 'timeout' }), remaining),
      });
      signal?.addEventListener('abort', onAbort, { once: true });
      engineEvent(ev, 'approval.request', { approval: { requestId, ...(requireHuman ? { reason: EXPLICIT_REASON } : {}) } });
      broadcast({ type: 'approval.pending', approval });
      integrations.onApprovalPending(approval);
      slack?.notifyPending(approval);
    });
    signal?.removeEventListener('abort', onAbort);
    broadcast({ type: 'approval.resolved', requestId, decision: d.decision, ...(d.by ? { by: d.by } : {}) });
    slack?.notifyResolved(requestId, d);
    return finish(d.decision, requestId, d.reason, d.by, policyId);
  };

  const addLesson = (body: unknown): Lesson => {
    const i = (body ?? {}) as Partial<LessonInput>;
    if (i.verified !== true) throw new HttpError(400, 'lesson must be verified (principle 5)');
    if (typeof i.evidence !== 'string' || !i.evidence.trim()) throw new HttpError(400, 'evidence required');
    if (typeof i.text !== 'string' || !i.text.trim()) throw new HttpError(400, 'text required');
    if (!i.source || typeof i.source.tool !== 'string') throw new HttpError(400, 'source.tool required');
    if (i.tags !== undefined && !(Array.isArray(i.tags) && i.tags.every((t) => typeof t === 'string'))) {
      throw new HttpError(400, 'tags must be strings');
    }
    const src = i.source;
    // Lessons written by an agent (they carry a session) need proof the engine recorded itself: a passing test run of
    // the same project or session in the last hour, not followed by a failing one. People (CLI, team imports) vouch.
    let evidence = i.evidence;
    if (src.sessionId) {
      const v = verifyFromEvents(store.recent(5000), { sessionId: src.sessionId, ...(i.project ? { project: i.project } : {}) });
      if (!v.ok) {
        throw new HttpError(422, v.reason === 'last-test-failed'
          ? 'not verified: the latest test run failed; fix it and run the tests again (principle 5)'
          : 'not verified: AgentCity saw no passing test run in this project in the last hour; run the tests first (principle 5)');
      }
      evidence = sealEvidence(i.evidence, v.proof);
    }
    const now = new Date().toISOString();
    const lesson: Lesson = redactDeep({
      id: newId(),
      text: i.text,
      ...(i.project ? { project: i.project } : {}),
      tags: i.tags ?? [],
      source: { tool: src.tool, ...(src.sessionId ? { sessionId: src.sessionId } : {}), ...(src.agentId ? { agentId: src.agentId } : {}) },
      evidence,
      verified: true,
      score: 1,
      uses: 0,
      createdAt: now,
      updatedAt: now,
    });
    store.addLesson(lesson);
    ingest(createEvent({
      source: { tool: lesson.source.tool },
      session: { id: lesson.source.sessionId ?? 'agentcity', ...(lesson.project ? { project: lesson.project } : {}) },
      agent: { id: lesson.source.agentId ?? 'agentcity' },
      kind: 'lesson.write',
      lesson: { id: lesson.id, text: lesson.text, evidence: lesson.evidence, score: lesson.score },
    }));
    return lesson;
  };

  const lessonFeedback = (id: string, body: unknown): Lesson => {
    const l = store.getLesson(id);
    if (!l) throw new HttpError(404, 'lesson not found');
    const helped = (body as { helped?: unknown } | null | undefined)?.helped;
    if (typeof helped !== 'boolean') throw new HttpError(400, 'helped:boolean required');
    const next: Lesson = { ...l, uses: l.uses + 1, score: Math.max(0, l.score + (helped ? 1 : -1)), updatedAt: new Date().toISOString() };
    store.updateLesson(next);
    return next;
  };

  /** An agent may accept a proposal only this soon after the engine observed the fix. */
  const AGENT_ACCEPT_MS = 60 * 60 * 1000;
  const lessonRoutes = createLessonRoutes({ store, emit: (ev) => void ingest(ev) });
  // AGENTCITY_LOOP_GUARD=0 turns the loop guard off
  const loopGuard = process.env.AGENTCITY_LOOP_GUARD === '0' ? { onEvent: () => {}, check: () => undefined } : createLoopGuard();
  const learner = createLearner({ home, store, emit: (ev) => void ingest(ev) });
  const runMaintenance = () => { try { learner.maintain(); } catch { /* best effort */ } };
  runMaintenance();
  const maintenanceTimer = setInterval(runMaintenance, 24 * 60 * 60 * 1000);
  maintenanceTimer.unref?.();

  const timeTravel = createTimeTravelRoutes({
    snapshots,
    sessionCwd: (id) => sessions.get(id)?.cwd,
    isPaused: (id) => paused.has(id),
    emit: (id, action, summary, timeTravel) => {
      const s = sessions.get(id);
      ingest(createEvent({ source: { tool: 'agentcity' }, session: { id, ...(s?.cwd ? { cwd: s.cwd } : {}) }, agent: { id: 'agentcity' }, kind: 'metric', step: { action, category: 'other', summary: summary.slice(0, 200) }, timeTravel }));
    },
  });

  const readBody = (req: http.IncomingMessage): Promise<unknown> =>
    new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let size = 0;
      req.on('data', (c: Buffer) => {
        size += c.length;
        if (size > MAX_BODY) {
          reject(new HttpError(413, 'body too large'));
          req.destroy();
        } else chunks.push(c);
      });
      req.on('end', () => {
        const txt = Buffer.concat(chunks).toString('utf8');
        if (!txt.trim()) return resolve(undefined);
        try {
          resolve(JSON.parse(txt));
        } catch {
          reject(new HttpError(400, 'invalid JSON'));
        }
      });
      req.on('error', reject);
    });

  const serveStatic = (urlPath: string, res: http.ServerResponse): boolean => {
    if (!opts.staticDir) return false;
    const root = path.resolve(opts.staticDir);
    let rel: string;
    try {
      rel = decodeURIComponent(urlPath);
    } catch {
      return false;
    }
    const candidates = [path.join(root, rel), path.join(root, rel, 'index.html'), path.join(root, `${rel}.html`), path.join(root, 'index.html')];
    for (const f of candidates) {
      const abs = path.resolve(f);
      if (abs !== root && !abs.startsWith(root + path.sep)) continue;
      try {
        if (!fs.statSync(abs).isFile()) continue;
      } catch {
        continue;
      }
      res.writeHead(200, { 'content-type': MIME[path.extname(abs).toLowerCase()] ?? 'application/octet-stream' });
      fs.createReadStream(abs).pipe(res);
      return true;
    }
    return false;
  };

  const send = (res: http.ServerResponse, status: number, data: unknown): void => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
  };

  const route = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
    const origin = req.headers.origin;
    if (origin) {
      if (!originOk(origin)) return send(res, 403, { error: 'origin not allowed' });
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('vary', 'origin');
      res.setHeader('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('access-control-allow-headers', 'content-type');
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const p = url.pathname.replace(/\/+$/, '') || '/';
    const m = req.method ?? 'GET';
    let mm: RegExpMatchArray | null;
    const param = (x: RegExpMatchArray): string => decodeURIComponent(x[1] ?? '');

    if (m === 'GET' && p === '/health') return send(res, 200, health);
    if (m === 'POST' && p === '/events') {
      const body = await readBody(req);
      const list: unknown[] = Array.isArray(body) ? body : [body];
      let accepted = 0;
      for (const e of list) if (ingest(e)) accepted++;
      return send(res, 200, { accepted, rejected: list.length - accepted });
    }
    if (m === 'POST' && p === '/hooks/pre-tool') {
      const ac = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) ac.abort();
      });
      const body = await readBody(req);
      const out = await preTool(body, ac.signal);
      if (ac.signal.aborted) return;
      return send(res, 200, out);
    }
    if (m === 'GET' && p === '/approvals') return send(res, 200, [...pending.values()].map((x) => x.approval));
    if (m === 'POST' && (mm = p.match(/^\/approvals\/([^/]+)$/))) {
      const body = (await readBody(req)) as ApprovalDecision | undefined;
      if (!body || !decide(param(mm), body)) return send(res, 404, { error: 'approval not found or invalid decision' });
      return send(res, 200, { ok: true });
    }
    if (m === 'GET' && p === '/sessions') {
      return send(res, 200, [...sessions.values(), ...peerSessions.values()].sort((a, b) => b.lastEventAt.localeCompare(a.lastEventAt)));
    }
    if (m === 'GET' && p === '/sync') return send(res, 200, sync ? { enabled: true, ...sync.status() } : { enabled: false });
    if (m === 'GET' && p === '/slack') return send(res, 200, slack ? { enabled: true, ...slack.status() } : { enabled: false });
    if (m === 'GET' && p === '/team') {
      return send(res, 200, {
        sharing: teamShare ? { handle: teamShare.handle, port: teamShare.port } : null,
        peers: followers.map((f) => f.status()),
      });
    }
    if (m === 'GET' && (mm = p.match(/^\/sessions\/([^/]+)\/events$/))) return send(res, 200, store.sessionEvents(param(mm)));
    if (m === 'POST' && (mm = p.match(/^\/sessions\/([^/]+)\/control$/))) {
      const body = (await readBody(req)) as ControlCommand | undefined;
      if (!body || typeof body !== 'object') throw new HttpError(400, 'command required');
      control(param(mm), body);
      return send(res, 200, { ok: true });
    }
    if (m === 'GET' && p === '/policies') return send(res, 200, policies.list());
    if (m === 'GET' && p === '/packs') return send(res, 200, { packs: packs.packs, invalid: packs.invalid, policies: packPolicies.list() });
    if (m === 'POST' && p === '/packs/reload') {
      packs = loadPacks(home);
      packPolicies.set(packs.policies);
      return send(res, 200, { packs: packs.packs, invalid: packs.invalid });
    }
    if (m === 'GET' && p === '/themes') return send(res, 200, packs.themes);
    if (m === 'PUT' && p === '/policies') {
      const body = await readBody(req);
      if (!isPolicyArray(body)) throw new HttpError(400, 'invalid policies');
      policies.set(body);
      savePolicies(home, body);
      return send(res, 200, { ok: true });
    }
    if (m === 'GET' && p === '/lessons') {
      const list = store.searchLessons(url.searchParams.get('q') || undefined, url.searchParams.get('project') || undefined);
      // active=1 (agents): archived lessons (duplicates, low score, stale) are left out; people see them all
      return send(res, 200, url.searchParams.get('active') === '1' ? list.filter((l) => !l.tags.includes(ARCHIVED)) : list);
    }
    if (m === 'POST' && p === '/lessons/brief') {
      const b = ((await readBody(req)) ?? {}) as { project?: unknown; sessionId?: unknown; tool?: unknown };
      if (typeof b.sessionId !== 'string' || !b.sessionId) throw new HttpError(400, 'sessionId required');
      return send(res, 200, learner.brief(typeof b.project === 'string' && b.project ? b.project : undefined, b.sessionId,
        typeof b.tool === 'string' ? b.tool : undefined));
    }
    if (m === 'GET' && p === '/lessons/proposals') {
      const proj = url.searchParams.get('project') || undefined;
      const recent = url.searchParams.get('recent') === '1';
      return send(res, 200, learner.proposals().filter((x) =>
        (!proj || x.project === proj) && (!recent || Date.now() - Date.parse(x.createdAt) <= AGENT_ACCEPT_MS)));
    }
    if (m === 'POST' && (mm = p.match(/^\/lessons\/proposals\/([^/]+)\/accept$/))) {
      const prop = learner.proposals().find((x) => x.id === param(mm!));
      if (!prop) throw new HttpError(404, 'proposal not found');
      const b = ((await readBody(req)) ?? {}) as { text?: unknown; by?: unknown; project?: unknown };
      const byAgent = b.by === 'agent';
      const given = typeof b.text === 'string' ? b.text.trim() : '';
      if (byAgent) {
        // an agent accepts only what it just fixed in its own project, and must write the cause itself
        if (Date.now() - Date.parse(prop.createdAt) > AGENT_ACCEPT_MS) throw new HttpError(403, 'proposal too old for an agent: a person can accept it in the UI');
        if (prop.project && b.project !== prop.project) throw new HttpError(403, 'proposal belongs to another project');
        if (given.length < 15 || given.includes('(Describe')) throw new HttpError(422, 'write the cause in one sentence');
      }
      const text = given || prop.text;
      // the proof is what the engine itself observed (failed run, edits, passing run); a person or the agent that fixed it accepts it
      const lesson = addLesson({
        text, verified: true, tags: ['propuesta', ...(byAgent ? ['agente'] : [])], ...(prop.project ? { project: prop.project } : {}),
        evidence: `${prop.evidence}\n— propuesta por AgentCity a partir de eventos observados; aceptada por ${byAgent ? 'el agente' : 'una persona'}`,
        source: { tool: 'agentcity' },
      });
      learner.takeProposal(prop.id);
      learner.syncRuleFile();
      return send(res, 200, lesson);
    }
    if (m === 'DELETE' && (mm = p.match(/^\/lessons\/proposals\/([^/]+)$/))) {
      return send(res, learner.takeProposal(param(mm)) ? 200 : 404, { ok: true });
    }
    if (m === 'POST' && p === '/lessons/maintain') return send(res, 200, learner.maintain());
    if (m === 'GET' && p === '/memory/impact') return send(res, 200, learner.impact());
    if (m === 'GET' && p === '/learning/config') return send(res, 200, learner.getConfig());
    if (m === 'PUT' && p === '/learning/config') {
      const b = (await readBody(req)) as { autoLearn?: unknown };
      if (typeof b?.autoLearn !== 'boolean') throw new HttpError(400, 'autoLearn:boolean required');
      const cfg = learner.setConfig({ autoLearn: b.autoLearn });
      if (cfg.autoLearn) learner.syncRuleFile();
      return send(res, 200, cfg);
    }
    if (m === 'GET' && p === '/budget') {
      const b = readBudgetConfig(home);
      return send(res, 200, { sessionTokens: b?.sessionTokens ?? null, setAt: b?.setAt ?? null });
    }
    if (m === 'PUT' && p === '/budget') {
      const b = (await readBody(req)) as { sessionTokens?: unknown };
      if (b?.sessionTokens === null || b?.sessionTokens === undefined || b?.sessionTokens === 0) {
        writeBudget(home, undefined);
        return send(res, 200, { sessionTokens: null, setAt: null });
      }
      if (typeof b.sessionTokens !== 'number' || !Number.isFinite(b.sessionTokens) || b.sessionTokens < 1000) {
        throw new HttpError(400, 'sessionTokens must be null or >= 1000');
      }
      writeBudget(home, b.sessionTokens);
      const saved = readBudgetConfig(home);
      return send(res, 200, { sessionTokens: saved?.sessionTokens ?? null, setAt: saved?.setAt ?? null });
    }
    if (m === 'POST' && p === '/lessons') {
      const created = addLesson(await readBody(req));
      learner.syncRuleFile();
      return send(res, 200, created);
    }
    if (m === 'POST' && (mm = p.match(/^\/lessons\/([^/]+)\/feedback$/))) {
      const updated = lessonFeedback(param(mm), await readBody(req));
      learner.syncRuleFile();
      return send(res, 200, updated);
    }
    const lr = await lessonRoutes(m, p, () => readBody(req));
    if (lr) {
      if (lr.status === 200) learner.syncRuleFile();
      return send(res, lr.status, lr.data);
    }
    const ar = auditRoute(audit, m, p, url.searchParams);
    if (ar) {
      res.writeHead(ar.status, { 'content-type': ar.contentType });
      res.end(ar.body);
      return;
    }
    const tt = await timeTravel(m, p, () => readBody(req));
    if (tt) return send(res, tt.status, tt.data);
    const ir = await integrations.route(m, p, () => readBody(req));
    if (ir) return send(res, ir.status, ir.data);
    if (m === 'GET' && serveStatic(url.pathname, res)) return;
    send(res, 404, { error: 'not found' });
  };

  const server = http.createServer((req, res) => {
    route(req, res).catch((err: unknown) => {
      if (res.headersSent) {
        res.end();
        return;
      }
      if (err instanceof HttpError) send(res, err.status, { error: err.message });
      else send(res, 500, { error: 'internal error' });
    });
  });
  server.requestTimeout = 0; // pre-tool may wait for a human decision

  const wss = new WebSocketServer({
    server,
    path: '/ws',
    verifyClient: (info: { origin?: string }) => originOk(info.origin),
  });
  wss.on('connection', (ws) => {
    clients.add(ws);
    const hello: ServerMessage = {
      type: 'hello',
      health,
      sessions: [...sessions.values(), ...peerSessions.values()],
      approvals: [...pending.values()].map((x) => x.approval),
      recent: [...recent, ...peerRecent],
    };
    ws.send(JSON.stringify(hello));
    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(String(data)) as ClientMessage;
        if (msg.type === 'approval.decide') decide(msg.requestId, msg.decision);
        else if (msg.type === 'control') control(msg.sessionId, msg.command);
      } catch {
        // malformed client messages are ignored
      }
    });
    ws.on('close', () => clients.delete(ws));
    ws.on('error', () => clients.delete(ws));
  });

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, DEFAULT_HOST, () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (err) {
    store.close();
    snapshots.close();
    throw err;
  }
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  origins = allowedOrigins(actualPort);
  boundPort = actualPort;
  lock.setPort(actualPort);

  let mobile: MobileHandle | undefined;
  try {
    if (opts.mobile) {
      mobile = await startMobileApprovals(
        { list: () => [...pending.values()].map((x) => x.approval), decide },
        opts.mobile === true ? {} : opts.mobile,
      );
    }
    if (opts.team?.share) teamShare = await startTeamShare(() => recent, opts.team.share === true ? {} : opts.team.share);
    for (const peer of opts.team?.peers ?? []) followers.push(followPeer(peer, ingestPeer));
    if (opts.sync) sync = startSync(opts.sync, ingestPeer, opts.syncDeps);
    if (opts.slack) {
      const bad = validateSlackOptions(opts.slack);
      if (bad) throw new Error(bad);
      slack = startSlackApprovals(opts.slack, decide, opts.slackDeps);
    }
  } catch (err) {
    sync?.close();
    slack?.close();
    for (const f of followers) f.close();
    await teamShare?.close();
    await mobile?.close();
    await new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); });
    store.close();
    snapshots.close();
    lock.release();
    throw err;
  }

  return {
    port: actualPort,
    storeKind: store.kind,
    ...(mobile ? { mobile } : {}),
    ...(teamShare ? { team: teamShare } : {}),
    async close() {
      clearInterval(maintenanceTimer);
      for (const t of usageTimers.values()) clearTimeout(t);
      sync?.close();
      slack?.close();
      for (const f of followers) f.close();
      await teamShare?.close();
      await mobile?.close();
      for (const id of [...pending.keys()]) decide(id, { decision: 'deny', by: 'agentcity', reason: 'shutdown' });
      for (const set of pauseWaiters.values()) for (const w of [...set]) w.resolve(false);
      for (const c of clients) c.terminate();
      await new Promise<void>((r) => wss.close(() => r()));
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
      store.close();
      snapshots.close();
      lock.release();
    },
  };
}
