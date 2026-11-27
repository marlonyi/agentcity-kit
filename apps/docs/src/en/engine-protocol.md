# Engine protocol

The engine listens only on `http://127.0.0.1:4317` (`AGENTCITY_PORT`). Types live in `@agentcity/spec` (`protocol.ts`).

## HTTP (JSON)

| Method and path | Body | Response |
|---|---|---|
| `GET /health` | — | `{ ok, name: 'agentcity-engine', version, specVersion }` |
| `POST /events` | `AgentEvent` or `AgentEvent[]` | `{ accepted, rejected }` |
| `POST /hooks/pre-tool` | `{ event }` | `{ decision, reason?, requestId?, policyId? }` (blocks until decision or timeout) |
| `GET /approvals` | — | `PendingApproval[]` |
| `POST /approvals/:requestId` | `{ decision, by?, reason? }` | `{ ok: true }` |
| `GET /sessions` | — | `SessionSummary[]` |
| `GET /sessions/:id/events` | — | `AgentEvent[]` (replay) |
| `POST /sessions/:id/control` | `{ type: 'pause' }`, `{ type: 'resume' }` or `{ type: 'prune', nodeId }` | `{ ok: true }` |
| `GET /policies` | — | `Policy[]` |
| `PUT /policies` | `Policy[]` | `{ ok: true }` |
| `GET /lessons?q=&project=` | — | `Lesson[]` |
| `POST /lessons` | `LessonInput` | `Lesson` or `{ error }` (rejected unless verified) |

## WebSocket `/ws`

The server pushes `ServerMessage`: `hello` (health, sessions, approvals and recent events), `event`, `approval.pending`, `approval.resolved` and `session.update`.

The client may send `ClientMessage`:

- `{ type: 'approval.decide', requestId, decision }`
- `{ type: 'control', sessionId, command }`

## Constants

`DEFAULT_PORT = 4317`, `HOOK_CONNECT_TIMEOUT_MS = 40`, `APPROVAL_TIMEOUT_MS = 300000` (5 min).
