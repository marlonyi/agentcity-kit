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

## Memoria de equipo (vía git)

```bash
agentcity memory share <id> [--dir repo]     # escribe la lección en <repo>/.agentcity/team-lessons.jsonl
agentcity memory pull [--dir repo] [--yes]   # importa las lecciones del equipo que aún no tienes
```

- Solo se comparten lecciones verificadas. En el archivo van texto, etiquetas, proyecto, evidencia, herramienta de origen y fecha; **no** van ids de sesión ni de agente, ni puntuaciones.
- Se filtran secretos al escribir y al leer.
- `pull` trata el archivo como dato no confiable: ignora líneas mal formadas o demasiado largas, muestra cada lección y pide confirmación (salvo `--yes`). Las importadas llevan la etiqueta `team` y origen `team`.
- No hay servidor: el archivo viaja con el historial de git del proyecto y se revisa en los PR como cualquier otro cambio.
