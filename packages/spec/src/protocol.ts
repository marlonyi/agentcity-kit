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
 *   POST /lessons/:id/feedback        body: { helped: boolean } -> Lesson
 *
 * Observatory and time travel (protocol 0.2, additive):
 *   GET  /sessions/:id/files          -> FileChange[]          (diff view: before/after of each file an agent wrote)
 *   GET  /sessions/:id/checkpoints    -> Checkpoint[]          (one per write step, oldest first)
 *   POST /sessions/:id/rewind         body: RewindRequest -> RewindResult   (session must be paused)
 *   POST /sessions/:id/fork           body: ForkRequest -> ForkResult       (git repos only; 409 otherwise)
 *   GET  /integrations                -> IntegrationStatus[]  (GitHub, Slack, OTel: all opt-in, off by default)
 *   PUT  /integrations/:id            body: IntegrationConfig -> IntegrationStatus
 *   POST /sessions/:id/export/otel    body: { endpoint?: string } -> { spans: number }  (explicit, user-triggered)
 *   POST /sessions/:id/share/github   body: { pr: number } -> { url: string; markdown: string }  (404 unless GitHub is enabled)
 *
 * Editable memory and audit (protocol 0.3, additive):
 *   PATCH  /lessons/:id               body: LessonPatch -> Lesson  (evidence/verified never change; emits lesson.write {edited:true})
 *   DELETE /lessons/:id               -> { ok: true }          (hard delete; emits metric 'lesson.deleted'). Not exposed over MCP.
 *   GET    /audit?from=&to=&session=&format=json|jsonl|csv -> AuditRow[] (json) | JSONL | CSV   (hash-chained, local only)
 *   GET    /audit/verify              -> AuditVerifyResult
 *
 * Team city (protocol 0.5, additive; opt-in, separate LAN listener, Bearer token):
 *   GET /api/team/stream              -> text/event-stream of TeamEvent (reduced: no targets, content or lessons)
 * Events received from teammates carry `peer: { handle }`, are broadcast to the UI as usual and are never stored,
 * audited or matched against policies. Their sessions are reported with SessionSummary.peer.
 *
 * Marketplace packs (protocol 0.5, additive; local files in ~/.agentcity/packs):
 *   GET  /packs                       -> { packs, invalid, policies }   (pack policies: deny/ask only, run after the user's)
 *   POST /packs/reload                -> { packs, invalid }
 *   GET  /themes                      -> city theme objects from installed theme packs (validated by the UI)
 *
 * Team server sync (protocol 0.5, additive; opt-in): GET /sync -> { enabled, state, sent, dropped, ... }.
 * The team server's own API is versioned separately (docs/spec/servidor.md).
 *
 * WebSocket at /ws: server pushes ServerMessage; client may send ClientMessage.
 */
import type { AgentEvent } from './schema.js';

export const PROTOCOL_VERSION = '0.6';
export const DEFAULT_PORT = 4317;
export const DEFAULT_HOST = '127.0.0.1';
/** Hooks must finish fast when the engine is down. */
export const HOOK_CONNECT_TIMEOUT_MS = 40;
/** Max wait for a human decision before the default action applies. */
export const APPROVAL_TIMEOUT_MS = 5 * 60_000;

export type HealthResponse = { ok: true; name: 'agentcity-engine'; version: string; specVersion: string; protocolVersion: string };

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

export type PreToolRequest = {
  event: AgentEvent;
  /**
   * Protocol 0.4. true = an explicit approval request (SDK requestApproval, MCP pedir_aprobacion, LangGraph/CrewAI
   * requireApprovalFor, Copilot tool): a human must decide. The engine turns a policy 'allow' into 'ask'; a policy
   * 'deny' still denies. Absent/false = a hook's ordinary pre-tool check, decided by policies as before.
   */
  requireHuman?: boolean;
};
export type PreToolResponse = { decision: 'allow' | 'deny'; reason?: string; requestId?: string; policyId?: string };

export type PendingApproval = {
  requestId: string; event: AgentEvent; createdAt: string; policyId?: string;
  /** Protocol 0.4: why a human is asked (e.g. the agent explicitly requested approval). */
  reason?: string;
};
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
  /** Protocol 0.5: handle of the teammate this session belongs to (team city). Absent for local sessions. */
  peer?: string;
  /** Protocol 0.6: tokens per agent and model, from the agent's own local transcript (Claude Code). */
  usage?: SessionUsage;
};

/** Protocol 0.6: tokens one agent used. tokens = input + output + cacheWrite (cache reads are listed apart). */
export type AgentUsage = {
  agentId: string;
  /** The model that used most of this agent's tokens. */
  model: string;
  tier: 'opus' | 'sonnet' | 'haiku' | 'other';
  tokens: number;
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
};
export type SessionUsage = {
  total: number;
  byTier: Partial<Record<AgentUsage['tier'], number>>;
  agents: AgentUsage[];
  updatedAt: string;
  /** Token budget per session when one is set (agentcity budget); tool calls are denied once total reaches it. */
  budget?: number;
  /** Tokens counted against the budget (sessions open before it was set count from then). */
  budgetUsed?: number;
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

/** PATCH /lessons/:id. Only these fields are editable; `project: null` clears it. */
export type LessonPatch = { text?: string; tags?: string[]; project?: string | null };

/** Who took an approval decision: a person (UI, CLI, Slack...), a policy, or AgentCity itself (timeout, pause, prune). */
export type AuditActor = 'human' | 'policy' | 'auto';
/** One row of the append-only audit log (~/.agentcity/audit.jsonl), derived from an event. */
export type AuditRow = {
  seq: number;
  ts: string;
  eventId: string;
  sessionId: string;
  tool: string;
  agentId: string;
  kind: string;
  action?: string;
  category?: string;
  /** Redacted and truncated to 300 chars. */
  target?: string;
  status?: string;
  decision?: 'allow' | 'deny';
  decidedBy?: string;
  actor?: AuditActor;
  reason?: string;
  costUsd?: number;
  /** sha256 of the previous row ('0' x 64 for the first one). */
  prevHash: string;
  /** sha256(prevHash + canonical JSON of the row without `hash`). */
  hash: string;
};
export type AuditFormat = 'json' | 'jsonl' | 'csv';
export type AuditVerifyResult = { ok: boolean; rows: number; head?: string; brokenAt?: number; reason?: string };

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

/** Before/after of a file written by an agent. Content is null when not captured (too large, binary, secret file,
 * or containing secrets: snapshots are never stored for content that redactSecrets would alter). */
export type FileChange = {
  path: string; // relative to session.cwd when inside it
  eventId: string; // the step.start that wrote it
  ts: string;
  action: string;
  agentId: string;
  before: string | null;
  after: string | null;
  created: boolean;
  deleted: boolean;
  skipped?: 'too-large' | 'binary' | 'secret' | 'outside-cwd' | 'unreadable';
};

/** A point in time you can rewind to: the state of the files just before a write step. */
export type Checkpoint = {
  id: string;
  eventId: string;
  ts: string;
  /** English fallback, e.g. 'Before Edit src/cart.ts'. UIs should translate labelKey when present. */
  label: string;
  /** i18n key, e.g. 'checkpoint.before', with labelParams { action, path }. */
  labelKey?: string;
  labelParams?: Record<string, string>;
  files: string[];
};

export type RewindRequest = { checkpointId: string };
export type RewindResult = { restored: string[]; deleted: string[]; skipped: string[] };
export type ForkRequest = { checkpointId: string; name?: string };
export type ForkResult = { branch: string; worktree: string; /** Files written in the worktree to reach the checkpoint state. */ applied?: RewindResult };

export type IntegrationId = 'github' | 'slack' | 'otel';
export type IntegrationConfig = {
  enabled: boolean;
  /** github: repo 'owner/name' (token comes from GITHUB_TOKEN or the gh CLI's auth token, never stored);
   * slack: incoming webhook URL (stored only in ~/.agentcity/config.json); otel: OTLP/HTTP endpoint. */
  target?: string;
};
export type IntegrationStatus = { id: IntegrationId; enabled: boolean; configured: boolean; target?: string; lastError?: string };
