# Protocolo del engine

El engine escucha solo en `http://127.0.0.1:4317` (`AGENTCITY_PORT`). Los tipos están en `@agent-city/spec` (`protocol.ts`).

## HTTP (JSON)

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /health` | — | `{ ok, name: 'agentcity-engine', version, specVersion }` |
| `POST /events` | `AgentEvent` o `AgentEvent[]` | `{ accepted, rejected }` |
| `POST /hooks/pre-tool` | `{ event }` | `{ decision, reason?, requestId?, policyId? }` (espera decisión o timeout) |
| `GET /approvals` | — | `PendingApproval[]` |
| `POST /approvals/:requestId` | `{ decision, by?, reason? }` | `{ ok: true }` |
| `GET /sessions` | — | `SessionSummary[]` |
| `GET /sessions/:id/events` | — | `AgentEvent[]` (repetición) |
| `POST /sessions/:id/control` | `{ type: 'pause' }`, `{ type: 'resume' }` o `{ type: 'prune', nodeId }` | `{ ok: true }` |
| `GET /policies` | — | `Policy[]` |
| `PUT /policies` | `Policy[]` | `{ ok: true }` |
| `GET /lessons?q=&project=` | — | `Lesson[]` |
| `POST /lessons` | `LessonInput` | `Lesson` o `{ error }` (rechazada si no está verificada) |

## WebSocket `/ws`

El servidor envía `ServerMessage`: `hello` (salud, sesiones, aprobaciones y eventos recientes), `event`, `approval.pending`, `approval.resolved` y `session.update`.

El cliente puede enviar `ClientMessage`:

- `{ type: 'approval.decide', requestId, decision }`
- `{ type: 'control', sessionId, command }`

## Constantes

`DEFAULT_PORT = 4317`, `HOOK_CONNECT_TIMEOUT_MS = 40`, `APPROVAL_TIMEOUT_MS = 300000` (5 min).

## Protocolo 0.6: consumo de tokens

`SessionSummary.usage` (opcional) lleva el consumo por agente y modelo, leído del registro local de Claude Code: `total`, `byTier` (`opus`, `sonnet`, `haiku`, `other`), `agents[]` (`agentId`, `model`, `tier`, `tokens`, `input`, `output`, `cacheWrite`, `cacheRead`) y, si hay presupuesto, `budget` y `budgetUsed`. Se envía en vivo con `session.update`. Rutas nuevas: `POST /lessons/brief`, `GET /lessons/proposals`, `POST /lessons/proposals/:id/accept`, `DELETE /lessons/proposals/:id`, `POST /lessons/maintain`, `GET /memory/impact` y `GET /lessons?active=1`.
