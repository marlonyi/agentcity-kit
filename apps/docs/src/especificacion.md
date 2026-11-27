# Agent Activity Protocol — v0.1

Estándar abierto, publicado por separado de AgentCity, con el que cualquier adaptador describe lo que hace un agente. Alineado en lo posible con las convenciones semánticas de OpenTelemetry para IA generativa, para exportar trazas sin traducción con pérdidas. Estado: **borrador v0.1**. Implementación de referencia: `@agentcity/spec` (zod: `AgentEventSchema`, `parseEvent`, `createEvent`).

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
