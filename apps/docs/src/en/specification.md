# Agent Activity Protocol — v0.1

An open standard, published separately from AgentCity, that any adapter uses to describe what an agent does. Aligned where possible with the OpenTelemetry semantic conventions for generative AI, so traces can be exported without lossy translation. Status: **draft v0.1**. Reference implementation: `@agent-city/spec` (zod: `AgentEventSchema`, `parseEvent`, `createEvent`).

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

## Open standard: JSON Schema and conformance kit

The event specification is an open standard (MIT): any tool can emit AgentCity events without using our code.

- **JSON Schema** (2019-09), generated from the source of truth (`packages/spec/src/schema.ts`):
  `packages/spec/schema/agent-event.schema.json`, published as `@agent-city/spec/schema.json`, with
  `$id: urn:agentcity:schema:agent-event:<version>`. A test fails if the file and the types drift apart; regenerate it
  with `pnpm --filter @agent-city/spec schema`.
- **Conformance kit**: record what your tool emits (JSON Lines, one event per line, or a JSON array) and check it:

```bash
agentcity spec check events.jsonl      # exits 1 when there are errors
my-tool --emit | agentcity spec check -
agentcity spec schema                  # prints the JSON Schema
```

| Rule | Level | Checks |
|---|---|---|
| `json` | error | every line is JSON |
| `schema` | error | the event matches the schema |
| `duplicate-id` | error | `id`s are unique |
| `secret` | error | nothing looks like a token, key or secret (principle 7) |
| `reserved-peer` | error | no `peer` field or `peer:` prefix (reserved for team city) |
| `session-start` | warning | the session starts with `session.start` |
| `time-order` | warning | `ts` never goes back within a session |
| `end-without-start` | warning | every `step.end` has its `step.start` |

Reference examples: `packages/spec/conformance/valid/` and `packages/spec/conformance/invalid/`. From code:
`checkEventStream(text)` or `checkEvents(events)` from `@agent-city/spec`.

Note: patterns with `\p{L}` (e.g. the `peer` handle) need a validator with Unicode support (`u` in ECMAScript).

## Team server

API of the self-hosted server (`@agent-city/server`), versioned separately as `SERVER_PROTOCOL = '0.1'`:

| Route | Auth | What it does |
|---|---|---|
| `GET /healthz` | — | `{ ok, name, protocol }` |
| `GET /auth/login` · `GET /auth/callback` | — | OIDC SSO (PKCE, `state` in the signed `acs_login` cookie, `nonce`) |
| `POST /auth/logout` | session + CSRF | invalidates every session of the person |
| `GET /` | — | account page (devices; members and access log for admins) |
| `GET /api/me` · `GET/POST /api/tokens` · `DELETE /api/tokens/:id` | session (+ CSRF to change) | account and device tokens |
| `GET /api/users` · `POST /api/users/:id/active` · `GET /api/access-log` | admin session | members and access log |
| `GET /api/whoami` | device token | `{ handle, name, protocol }` |
| `POST /api/events` | device token | 1-200 events (max 512 KB); the server reduces them again (`toTeamEvent`) |
| `GET /api/stream` | device token | SSE: `data: { handle, event }` from the **other** members; their recent backlog first |

Rules: events with `peer` or `peer:` ids are rejected; the `handle` is always the server's; no events on disk. The
engine tags what it receives with `peer:srv:<handle>:…` ids, kept apart from the LAN team city (`peer:<handle>:…`). A
web session and a device token never stand in for each other.
