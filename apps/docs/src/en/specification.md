# Agent Activity Protocol — v0.1

An open standard, published separately from AgentCity, that any adapter uses to describe what an agent does. Aligned where possible with the OpenTelemetry semantic conventions for generative AI, so traces can be exported without lossy translation. Status: **draft v0.1**. Reference implementation: `@agentcity/spec` (zod: `AgentEventSchema`, `parseEvent`, `createEvent`).

## Event

```ts
type AgentEvent = {
  v: '0.1';                       // spec version
  id: string;                     // ULID
  ts: string;                     // ISO 8601 with offset
  source: { tool: 'claude-code' | 'cursor' | 'codex' | 'gemini-cli' | 'chatgpt' | 'proxy' | 'sdk' | string; version?: string };
  session: { id: string; parentId?: string; cwd?: string; project?: string };
  agent: {
    id: string;                   // stable within the session
    role?: 'director' | 'researcher' | 'coder' | 'tester' | 'reviewer' | string;
    model?: string;
    parentId?: string;            // subagents
  };
  kind:
    | 'session.start' | 'session.end'
    | 'plan.update'               // the Intent Map changed
    | 'step.start' | 'step.end'   // tool use or action
    | 'approval.request' | 'approval.result'
    | 'lesson.recall' | 'lesson.write'
    | 'handoff'                   // work passed from one agent to another
    | 'metric';
  step?: {
    action: string;               // raw tool name (Read, Edit, Bash...)
    category: 'search' | 'read' | 'write' | 'execute' | 'test' | 'plan' | 'communicate' | 'other';
    target?: string;              // file, URL or command, already redacted
    status?: 'ok' | 'error' | 'blocked' | 'cancelled';
    reversible?: boolean;
    confidence?: number;          // 0..1
    durationMs?: number;
    costUsd?: number;
    summary?: string;             // <= 200 characters
  };
  plan?: { nodes: PlanNode[] };
  approval?: { requestId: string; decision?: 'allow' | 'deny'; by?: string; reason?: string };
  lesson?: { id: string; text: string; evidence?: string; score?: number };
};

type PlanNode = {
  id: string; parentId?: string; label: string;
  state: 'pending' | 'active' | 'done' | 'failed' | 'pruned';
  confidence?: number; reversible?: boolean;
};
```

## Rules

- Unknown fields are ignored (forward compatibility).
- `step.target` and `step.summary` go through the secret filter before being emitted.
- A consumer must never fail on an unknown `kind` or `category`: treat it as `other`.
- Breaking changes = new major version; the engine accepts the current and the previous version.

## Version

Current version: `0.1` (field `v`). Planned for v0.2: correlation across sessions of different AIs on the same project, diff events (files and lines) and event signing for audit.
