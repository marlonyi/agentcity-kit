# Memoria verificada

Principio 5: **solo se aprende lo verificado**. El engine rechaza (`400`) cualquier lección sin `verified: true`, sin `evidence` no vacía, sin `text` o sin `source.tool`. Cada lección guarda origen (`source`), evidencia, puntuación (`score`, empieza en 1) y número de usos. Se almacena en `~/.agentcity/memory.db` (SQLite) y las búsquedas se ordenan por puntuación y usos.

## Herramientas MCP

| Herramienta | Qué hace |
|---|---|
| `consultar_memoria` `{query, project?}` | Busca lecciones verificadas (`GET /lessons`) |
| `recordar` `{text, evidence, verified, tags?, project?}` | Guarda una lección. Solo si `verified=true` y `evidence` describe las pruebas que pasaron |

`evidence` debe describir la ejecución de pruebas que pasó (comando y resultado), por ejemplo `pnpm test: 42 passed`.

## CLI y SDK

```bash
agentcity memory list
agentcity memory search "vitest windows"
agentcity memory add "Usar path.join en rutas" --evidence "pnpm test: 12 passed" --tag windows
```

Con el SDK: `ac.lesson.recall(query, project?)` y `ac.lesson.write({ text, evidence, verified: true })`.
