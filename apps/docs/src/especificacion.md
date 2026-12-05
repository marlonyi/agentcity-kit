# Agent Activity Protocol — v0.1

Estándar abierto, publicado por separado de AgentCity, con el que cualquier adaptador describe lo que hace un agente. Alineado en lo posible con las convenciones semánticas de OpenTelemetry para IA generativa, para exportar trazas sin traducción con pérdidas. Estado: **borrador v0.1**. Implementación de referencia: `@agent-city/spec` (zod: `AgentEventSchema`, `parseEvent`, `createEvent`).

## Evento

```ts
type AgentEvent = {
  v: '0.1';                       // versión de la especificación
  id: string;                     // ULID
  ts: string;                     // ISO 8601 con zona
  source: { tool: 'claude-code' | 'cursor' | 'codex' | 'gemini-cli' | 'chatgpt' | 'proxy' | 'sdk' | string; version?: string };
  session: { id: string; parentId?: string; cwd?: string; project?: string };
  agent: {
    id: string;                   // estable dentro de la sesión
    role?: 'director' | 'researcher' | 'coder' | 'tester' | 'reviewer' | string;
    model?: string;
    parentId?: string;            // subagentes
  };
  kind:
    | 'session.start' | 'session.end'
    | 'plan.update'               // el Mapa de Intención cambió
    | 'step.start' | 'step.end'   // uso de herramienta o acción
    | 'approval.request' | 'approval.result'
    | 'lesson.recall' | 'lesson.write'
    | 'handoff'                   // trabajo pasado de un agente a otro
    | 'metric';
  step?: {
    action: string;               // nombre crudo de la herramienta (Read, Edit, Bash...)
    category: 'search' | 'read' | 'write' | 'execute' | 'test' | 'plan' | 'communicate' | 'other';
    target?: string;              // archivo, URL o comando, ya sin secretos
    status?: 'ok' | 'error' | 'blocked' | 'cancelled';
    reversible?: boolean;
    confidence?: number;          // 0..1
    durationMs?: number;
    costUsd?: number;
    summary?: string;             // <= 200 caracteres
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

## Reglas

- Los campos desconocidos se ignoran (compatibilidad hacia adelante).
- `step.target` y `step.summary` pasan por el filtro de secretos antes de emitirse.
- Un consumidor nunca debe fallar por un `kind` o una `category` que no conoce: usa `other`.
- Cambios incompatibles = nueva versión mayor; el engine acepta la versión actual y la anterior.

## Versión

Versión actual: `0.1` (campo `v`). Pendiente para v0.2: correlación entre sesiones de distintas IAs sobre el mismo proyecto, eventos de diff (archivos y líneas) y firma de eventos para auditoría.

## Estándar abierto: JSON Schema y kit de conformidad

La especificación de eventos es un estándar abierto (MIT): cualquier herramienta puede emitir eventos AgentCity sin usar
nuestro código.

- **JSON Schema** (2019-09), generado desde la fuente de verdad (`packages/spec/src/schema.ts`):
  `packages/spec/schema/agent-event.schema.json`, publicado como `@agent-city/spec/schema.json`, con
  `$id: urn:agentcity:schema:agent-event:<versión>`. Un test falla si el archivo y los tipos dejan de coincidir;
  se regenera con `pnpm --filter @agent-city/spec schema`.
- **Kit de conformidad**: graba lo que emite tu herramienta (JSON Lines, un evento por línea, o un array JSON) y compruébalo:

```bash
agentcity spec check eventos.jsonl     # sale con 1 si hay errores
mi-herramienta --emit | agentcity spec check -
agentcity spec schema                  # imprime el JSON Schema
```

| Regla | Nivel | Qué comprueba |
|---|---|---|
| `json` | error | cada línea es JSON |
| `schema` | error | el evento cumple el esquema |
| `duplicate-id` | error | los `id` no se repiten |
| `secret` | error | nada parece un token, clave o secreto (principio 7) |
| `reserved-peer` | error | no usa `peer` ni el prefijo `peer:` (reservados a la ciudad de equipo) |
| `session-start` | aviso | la sesión empieza con `session.start` |
| `time-order` | aviso | `ts` no retrocede dentro de una sesión |
| `end-without-start` | aviso | cada `step.end` tiene su `step.start` |

Ejemplos de referencia: `packages/spec/conformance/valid/` y `packages/spec/conformance/invalid/`. Desde código:
`checkEventStream(texto)` o `checkEvents(eventos)` de `@agent-city/spec`.

Nota: los patrones con `\p{L}` (por ejemplo el `handle` de `peer`) necesitan un validador con soporte de Unicode
(`u` en ECMAScript).

## Servidor de equipo

API del servidor autohospedado (`@agent-city/server`), con versión propia `SERVER_PROTOCOL = '0.1'`:

| Ruta | Autenticación | Qué hace |
|---|---|---|
| `GET /healthz` | — | `{ ok, name, protocol }` |
| `GET /auth/login` · `GET /auth/callback` | — | SSO por OIDC (PKCE, `state` en cookie firmada `acs_login`, `nonce`) |
| `POST /auth/logout` | sesión + CSRF | invalida todas las sesiones de la persona |
| `GET /` | — | página de cuenta (dispositivos; miembros y accesos para administradores) |
| `GET /api/me` · `GET/POST /api/tokens` · `DELETE /api/tokens/:id` | sesión (+ CSRF al modificar) | cuenta y tokens de dispositivo |
| `GET /api/users` · `POST /api/users/:id/active` · `GET /api/access-log` | sesión de administrador | miembros y auditoría de accesos |
| `GET /api/whoami` | token de dispositivo | `{ handle, name, protocol }` |
| `POST /api/events` | token de dispositivo | 1-200 eventos (máx. 512 KB); el servidor los reduce de nuevo (`toTeamEvent`) |
| `GET /api/stream` | token de dispositivo | SSE: `data: { handle, event }` de los **demás** miembros; primero su historial reciente |

Reglas: los eventos con `peer` o ids `peer:` se rechazan; el `handle` siempre lo pone el servidor; nada de eventos en
disco. El engine marca lo recibido con ids `peer:srv:<handle>:…`, separados de la ciudad LAN (`peer:<handle>:…`).
Sesión web y token de dispositivo nunca se sustituyen entre sí.
