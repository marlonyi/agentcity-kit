/** Pure reducer of engine messages into the status shown by the extension (status bar, decorations). */
import type { AgentEvent, PendingApproval, ServerMessage, SessionSummary } from '@agent-city/spec';

export type ActiveFile = { sessionId: string; agentId: string; target: string; category: string; since: string };

export type EngineState = {
  connected: boolean;
  sessions: Map<string, SessionSummary>;
  approvals: Map<string, PendingApproval>;
  /** key: sessionId + agentId -> file being touched right now */
  activeFiles: Map<string, ActiveFile>;
};

export function emptyState(): EngineState {
  return { connected: false, sessions: new Map(), approvals: new Map(), activeFiles: new Map() };
}

const FILE_CATEGORIES = new Set(['read', 'write']);

export function applyEvent(s: EngineState, e: AgentEvent): void {
  const key = `${e.session.id}\u0000${e.agent.id}`;
  if (e.kind === 'step.start' && e.step?.target && FILE_CATEGORIES.has(e.step.category)) {
    s.activeFiles.set(key, { sessionId: e.session.id, agentId: e.agent.id, target: e.step.target, category: e.step.category, since: e.ts });
  } else if (e.kind === 'step.end' || e.kind === 'step.start') {
    s.activeFiles.delete(key);
  } else if (e.kind === 'session.end') {
    for (const [k, f] of s.activeFiles) if (f.sessionId === e.session.id) s.activeFiles.delete(k);
  }
}

/** Mutates and returns the state. */
export function reduce(s: EngineState, m: ServerMessage): EngineState {
  switch (m.type) {
    case 'hello':
      s.connected = true;
      s.sessions = new Map(m.sessions.map((x) => [x.id, x]));
      s.approvals = new Map(m.approvals.map((a) => [a.requestId, a]));
      s.activeFiles = new Map();
      for (const e of m.recent) applyEvent(s, e);
      break;
    case 'event':
      applyEvent(s, m.event);
      break;
    case 'approval.pending':
      s.approvals.set(m.approval.requestId, m.approval);
      break;
    case 'approval.resolved':
      s.approvals.delete(m.requestId);
      break;
    case 'session.update':
      s.sessions.set(m.session.id, m.session);
      if (m.session.endedAt) for (const [k, f] of s.activeFiles) if (f.sessionId === m.session.id) s.activeFiles.delete(k);
      break;
  }
  return s;
}

export function isLive(x: SessionSummary): boolean {
  return !x.endedAt;
}

/** Agents working = agents of live, non-paused sessions. */
export function workingAgents(s: EngineState): number {
  let n = 0;
  for (const x of s.sessions.values()) if (isLive(x) && !x.paused) n += Math.max(1, x.agents.length);
  return n;
}

export type StatusSummary = { connected: boolean; agents: number; pending: number; level: 'off' | 'ok' | 'warn' };

export function summarize(s: EngineState): StatusSummary {
  const pending = s.approvals.size;
  return { connected: s.connected, agents: workingAgents(s), pending, level: !s.connected ? 'off' : pending > 0 ? 'warn' : 'ok' };
}

/** Short human label for an approval: "Bash rm -rf dist". */
export function describeApproval(a: PendingApproval): string {
  const st = a.event.step;
  const parts = [st?.action ?? a.event.kind, st?.target].filter(Boolean);
  const text = parts.join(' ');
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
}

/** Resolves an event target (absolute or relative to the session cwd) to an absolute, normalized path for matching. */
export function resolveTarget(target: string, cwd: string | undefined, join: (...p: string[]) => string, isAbsolute: (p: string) => boolean): string {
  return isAbsolute(target) || !cwd ? target : join(cwd, target);
}

export function normalizePath(p: string): string {
  const n = p.replace(/\\/g, '/');
  // Windows and macOS file systems are case-insensitive by default.
  return /^[a-zA-Z]:\//.test(n) || process.platform !== 'linux' ? n.toLowerCase() : n;
}
