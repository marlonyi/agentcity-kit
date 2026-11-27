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
