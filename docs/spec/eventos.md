# Agent Activity Protocol — v0.1 (borrador)

Formato común con el que cualquier adaptador describe lo que hace un agente.
Alineado en lo posible con las convenciones semánticas de OpenTelemetry para IA generativa,
para poder exportar trazas sin traducción con pérdidas.

## Evento

```ts
type AgentEvent = {
  v: '0.1';                       // versión de la especificación
  id: string;                     // ULID
  ts: string;                     // ISO 8601 con zona
  source: {
    tool: 'claude-code' | 'cursor' | 'codex' | 'gemini-cli' | 'chatgpt' | 'proxy' | 'sdk' | string;
    version?: string;
  };
  session: { id: string; parentId?: string; cwd?: string; project?: string };
  agent: {
    id: string;                   // estable dentro de la sesión
    role?: 'director' | 'researcher' | 'coder' | 'tester' | 'reviewer' | string;
    model?: string;               // ej. 'claude-opus-5-5'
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
    confidence?: number;          // 0..1, si se conoce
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

## Pendiente para v0.2

- Correlación entre sesiones de distintas IAs sobre el mismo proyecto.
- Eventos de diff (archivos tocados y líneas).
- Firma de eventos para auditoría Enterprise.

## Protocolo del engine 0.2

El protocolo HTTP local del engine (127.0.0.1) tiene versión propia, `PROTOCOL_VERSION = '0.2'`, distinta de la
versión de eventos (`SPEC_VERSION = '0.1'`). `GET /health` devuelve ambas: `{ ok, name, version, specVersion, protocolVersion }`.
Los cambios de 0.2 son aditivos. Los tipos viven en `packages/spec/src/protocol.ts`.

### Observatorio de diferencias

Cuando llega un `step.start` (o un pre-tool) de categoría `write` cuyo `target` es una ruta, el engine lee el archivo
antes de responder (lectura síncrona, máx. 512 KB) y vuelve a leerlo al llegar el `step.end` correspondiente
(mismo `step.id`, o mismo agente y ruta). Si el pre-tool termina en `deny`, la instantánea se descarta.

`GET /sessions/:id/files` → `FileChange[]`

| campo | tipo | notas |
|---|---|---|
| `path` | string | relativa a `session.cwd` (con `/`) |
| `eventId` | string | el `step.start` que escribió |
| `ts`, `action`, `agentId` | string | |
| `before`, `after` | string \| null | `null` si no se capturó |
| `created`, `deleted` | boolean | el archivo no existía antes / ya no existe después |
| `skipped` | opcional | `too-large`, `binary`, `secret`, `outside-cwd`, `unreadable` |

Nunca se guarda contenido de rutas secretas (`.env`, claves) ni contenido que `redactSecrets` alteraría (`secret`).
No se leen rutas fuera de `cwd`, tampoco a través de directorios enlazados (`outside-cwd`), y los symlinks no se siguen (`unreadable`).

### Máquina del tiempo

`GET /sessions/:id/checkpoints` → `Checkpoint[]`, uno por paso de escritura con estado "antes" utilizable, del más antiguo al más reciente:
`{ id, eventId, ts, label, labelKey?, labelParams?, files }`. `label` va en inglés (`Before Edit src/cart.ts`);
las UIs traducen `labelKey` (`checkpoint.before`) con `labelParams` (`{ action, path }`). `files` son los archivos
modificados desde ese punto.

`POST /sessions/:id/rewind` `{ checkpointId }` → `RewindResult { restored, deleted, skipped }`. Responde 409 si la sesión no
está en pausa o tiene escrituras abiertas, 404 si el checkpoint no existe y 400 si alguna ruta sale de `cwd`. Cada archivo
tocado desde el checkpoint vuelve a su estado "antes" más antiguo dentro del rango (o se borra si se creó en ese rango).
Los que no tienen contenido capturado van a `skipped`.

`POST /sessions/:id/fork` `{ checkpointId, name? }` → `ForkResult { branch, worktree, applied? }`. Solo para repos git (409 si no lo es).
Crea `git worktree add -b agentcity/fork-<corto> <padre-de-la-raíz>/<nombre>-fork-<corto>` desde HEAD, copia los cambios sin
commitear del árbol original (seguidos y no seguidos) y aplica el mismo algoritmo que rewind sobre el worktree. El árbol original no se toca.

### Integraciones (opt-in, desactivadas por defecto)

- `GET /integrations` → `IntegrationStatus[]`; `PUT /integrations/:id` (`github` | `slack` | `otel`) con `IntegrationConfig { enabled, target? }`.
- `POST /sessions/:id/share/github` `{ pr, lang? }` publica la tarjeta de sesión en el PR (`lang`: `en` por defecto, o `es`).
- `POST /sessions/:id/export/otel` `{ endpoint? }` → `{ spans }`. La exportación siempre la lanza el usuario.

### Eventos del engine sobre la máquina del tiempo (extensión opcional)

Tras un rewind o un fork, el engine emite un evento `kind: 'metric'` con `source.tool: 'agentcity'`,
`step: { action: 'agentcity.rewind' | 'agentcity.fork', category: 'other', summary }` y el campo de extensión opcional
`timeTravel: { op: 'rewind' | 'fork', checkpointId, result?: RewindResult, branch?, worktree? }`.
Los consumidores que no lo conocen lo ignoran (regla de campos desconocidos).

## Protocolo del engine 0.3 (aditivo)

`PROTOCOL_VERSION = '0.3'`. Todo lo de 0.2 sigue igual. Tipos en `packages/spec/src/protocol.ts` (`LessonPatch`, `AuditRow`,
`AuditVerifyResult`, `AuditActor`, `AuditFormat`).

### Lecciones editables

El usuario puede ver, editar o borrar lo que se aprendió.

- `PATCH /lessons/:id` `LessonPatch { text?, tags?, project? }` → `Lesson`. `project: null` lo quita. Solo esos tres campos:
  cualquier otro (`evidence`, `verified`, `source`, `score`, `uses`, fechas) responde 400, porque la evidencia de la prueba que
  validó la lección no se reescribe (principio 5). Actualiza `updatedAt`, filtra secretos antes de guardar (como `POST /lessons`)
  y emite `lesson.write` con `source.tool: 'agentcity'` y el campo de extensión `lesson.edited: true`.
- `DELETE /lessons/:id` → `{ ok: true }`. Borrado real (no lógico). Emite `kind: 'metric'` con
  `step: { action: 'lesson.deleted', category: 'other', target: <id> }` y el campo de extensión `lessonId`.
- 404 si la lección no existe.
- El servidor MCP **no** expone editar ni borrar: la memoria es del usuario y un agente que pudiera borrarla o reescribirla
  podría ocultar sus errores o envenenar lo que aprenden otras IAs. Solo la UI y la CLI (`agentcity memory edit|rm`).

### Auditoría

Registro inmutable de qué hicieron los agentes, quién lo aprobó y cuánto costó. Nada sale del PC.

El engine añade una fila a `~/.agentcity/audit.jsonl` por cada evento aceptado (ya redactado). Si el archivo no existe al
arrancar, se rellena con los eventos guardados. Campos de `AuditRow`:

| campo | notas |
|---|---|
| `seq` | 1, 2, 3… sin huecos |
| `ts`, `eventId`, `sessionId`, `tool`, `agentId`, `kind` | del evento |
| `action`, `category`, `status`, `costUsd` | de `step` |
| `target` | redactado (`redactSecrets`) y truncado a 300 caracteres; para lecciones, `lesson:<id>` |
| `decision`, `decidedBy`, `reason` | de `approval` |
| `actor` | `human` (UI, CLI, cualquier persona), `policy` (una política decidió) o `auto` (AgentCity: timeout, pausa, poda) |
| `prevHash` | hash de la fila anterior (`0` × 64 en la primera) |
| `hash` | `sha256(prevHash + JSON canónico de la fila sin hash)`, claves en el orden de esta tabla, sin campos vacíos |

- `GET /audit?from=&to=&session=&format=json|jsonl|csv` → filas filtradas (fechas ISO; 400 si no lo son). `json` devuelve un
  array; `jsonl` una fila por línea; `csv` con cabecera fija, comillas RFC 4180 y celdas que empiezan por `= + - @` prefijadas
  con `'` (evita inyección de fórmulas). Las filas filtradas conservan su `hash` y `prevHash` originales.
- `GET /audit/verify` → `AuditVerifyResult { ok, rows, head?, brokenAt?, reason? }`. Recorre la cadena completa: JSON válido,
  `seq` consecutivo, `prevHash` igual al hash anterior y hash del contenido. Editar, borrar o reordenar una fila la rompe
  desde ese punto. Límite: quien pueda reescribir el archivo entero puede recalcular la cadena; para detectarlo, guarda `head`
  fuera de la máquina (p. ej. en el ticket de cierre). Firmar la cabeza queda para Enterprise.
- CLI: `agentcity audit export [--from --to --session --format csv] [--out archivo]` y `agentcity audit verify`
  (sale con 2 si la cadena está rota).

## Protocolo del engine 0.4 (aditivo)

`PROTOCOL_VERSION = '0.4'` (lo devuelve `GET /health` en `protocolVersion`). Todo lo de 0.3 sigue igual.

### Aprobación explícita (`requireHuman`)

`POST /hooks/pre-tool` acepta `PreToolRequest { event, requireHuman?: boolean }`. Con `requireHuman: true` (SDK
`requestApproval`, MCP `pedir_aprobacion`, LangGraph/CrewAI, Copilot):

- política `allow` → se trata como `ask`: queda pendiente con el flujo normal (pausa, plazo único, desconexión del cliente,
  Slack/integraciones, timeout → `deny`). `PendingApproval.reason` y `approval.request.approval.reason` dicen
  `the agent explicitly requested human approval`.
- política `deny` → sigue denegando.
- sin el campo (o `false`) → igual que en 0.3.

### Auditoría anclada

El engine guarda fuera del log un ancla `~/.agentcity/audit.head` = `{ seq, head }`, reescrita de forma atómica (tmp +
rename) en cada fila. El relleno inicial desde los eventos guardados solo ocurre si **no** hay ancla (primera vez). Si al
arrancar hay ancla y el log falta, está vacío o es más corto, `verify()` da `ok:false, reason:'log truncated'`; si la fila
`seq` del ancla no tiene ese `head`, `reason:'anchor mismatch'`. La detección se guarda en `audit.tamper` para que las filas
nuevas no la oculten; la numeración continúa tras el ancla. `brokenAt` es siempre el `seq` de la fila afectada.

### Un engine por directorio

`startEngine` crea `~/.agentcity/engine.lock` (flag `wx`, `{ pid, port }`). Si existe y el pid sigue vivo falla con
`EngineLockedError` (`code: 'ENGINE_LOCKED'`); si el pid murió, el lock se reemplaza. `close()` lo borra.

## Protocolo del engine 0.5 (aditivo): ciudad de equipo

`PROTOCOL_VERSION = '0.5'`. Todo lo de 0.4 sigue igual.

- Evento: campo opcional `peer: { handle }` (1 a 40 caracteres). Solo lo llevan los eventos recibidos del engine de un
  compañero; un adaptador nunca debe rellenarlo.
- `SessionSummary.peer?: string`: nombre del compañero dueño de la sesión. Ausente en las sesiones locales.
- Compartir (opt-in, `agentcity start --team`): servidor aparte en la red local, con token Bearer por arranque, que expone
  solo `GET /api/team/stream` (`text/event-stream`). Cada mensaje es un evento **reducido**: `v`, `id`, `ts`, `kind`,
  `source.tool`, `session.id` y `session.project`, `agent.id` y `agent.role`, y de `step` solo `action`, `category` y
  `status`. Nunca `target`, `summary`, `cwd`, plan, aprobaciones ni lecciones. Solo se comparten eventos locales (nunca
  los recibidos de otros compañeros).
- Seguir (`agentcity team add <enlace>`): el engine se conecta al flujo, valida cada evento con el esquema, lo marca con
  `peer`, prefija el id de sesión (`peer:<handle>:<id>`) y lo difunde a la interfaz. **No** se guarda en `memory.db`, no va
  a la auditoría, no genera instantáneas y no pasa por las políticas.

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
