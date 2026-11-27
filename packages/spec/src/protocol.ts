/**
 * Engine wire protocol (local only, 127.0.0.1). Shared contract between engine, adapters, ui-core, cli and mcp-server.
 *
 * HTTP (JSON):
 *   GET  /health                      -> HealthResponse
 *   POST /events                      body: AgentEvent | AgentEvent[] -> { accepted: number; rejected: number }
 *   POST /hooks/pre-tool              body: PreToolRequest -> PreToolResponse  (blocks until decision or timeout)
 *   GET  /approvals                   -> PendingApproval[]
 *   POST /approvals/:requestId        body: ApprovalDecision -> { ok: true }
 *   GET  /sessions                    -> SessionSummary[]
 *   GET  /sessions/:id/events         -> AgentEvent[]          (replay)
 *   GET  /policies                    -> Policy[]
 *   PUT  /policies                    body: Policy[] -> { ok: true }
 *   GET  /lessons?q=&project=         -> Lesson[]
 *   POST /lessons                     body: LessonInput -> Lesson | { error }  (rejected unless verified)
 *   POST /sessions/:id/control        body: ControlCommand -> { ok: true }
 *
 * WebSocket at /ws: server pushes ServerMessage; client may send ClientMessage.
 */
import type { AgentEvent } from './schema.js';

export const DEFAULT_PORT = 4317;
export const DEFAULT_HOST = '127.0.0.1';
/** Hooks must finish fast when the engine is down. */
export const HOOK_CONNECT_TIMEOUT_MS = 40;
/** Max wait for a human decision before the default action applies. */
export const APPROVAL_TIMEOUT_MS = 5 * 60_000;

export type HealthResponse = { ok: true; name: 'agentcity-engine'; version: string; specVersion: string };

export type PolicyAction = 'allow' | 'deny' | 'ask';
export type Policy = {
  id: string;
  description?: string;
  /** Matches tool action name (regex, case-insensitive). Omitted = any. */
  action?: string;
  /** Matches step.category. */
  category?: string;
  /** Regex on target (file path, command, URL). */
  target?: string;
  decision: PolicyAction;
  enabled?: boolean;
};

export type PreToolRequest = { event: AgentEvent };
export type PreToolResponse = { decision: 'allow' | 'deny'; reason?: string; requestId?: string; policyId?: string };

export type PendingApproval = { requestId: string; event: AgentEvent; createdAt: string; policyId?: string };
export type ApprovalDecision = { decision: 'allow' | 'deny'; by?: string; reason?: string };

export type SessionSummary = {
  id: string;
  tool: string;
  project?: string;
  cwd?: string;
  startedAt: string;
  lastEventAt: string;
  endedAt?: string;
  eventCount: number;
  agents: string[];
  paused?: boolean;
};

export type ControlCommand = { type: 'pause' } | { type: 'resume' } | { type: 'prune'; nodeId: string };

export type Lesson = {
  id: string;
  text: string;
  project?: string;
  tags: string[];
  source: { tool: string; sessionId?: string; agentId?: string };
  evidence: string;
  verified: boolean;
  score: number;
  uses: number;
  createdAt: string;
  updatedAt: string;
};
export type LessonInput = {
  text: string;
  project?: string;
  tags?: string[];
  source: { tool: string; sessionId?: string; agentId?: string };
  /** Must describe the passing test run (command + result). Required. */
  evidence: string;
  /** Must be true: only verified lessons are stored (principle 5). */
  verified: boolean;
};

export type ServerMessage =
  | { type: 'hello'; health: HealthResponse; sessions: SessionSummary[]; approvals: PendingApproval[]; recent: AgentEvent[] }
  | { type: 'event'; event: AgentEvent }
  | { type: 'approval.pending'; approval: PendingApproval }
  | { type: 'approval.resolved'; requestId: string; decision: 'allow' | 'deny'; by?: string }
  | { type: 'session.update'; session: SessionSummary };

export type ClientMessage =
  | { type: 'approval.decide'; requestId: string; decision: ApprovalDecision }
  | { type: 'control'; sessionId: string; command: ControlCommand };

export function engineUrl(port: number = Number(process.env.AGENTCITY_PORT) || DEFAULT_PORT): string {
  return `http://${DEFAULT_HOST}:${port}`;
}
