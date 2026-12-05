# AgentCity

**Enfoque (diciembre 2026):** que tus agentes de Claude Code gasten menos tokens. AgentCity reparte cada
tarea al modelo justo y muestra en vivo qué hace cada agente y cuántos tokens gasta.

**Medido (dic. 2026):** `opusplan` (Opus planifica, Sonnet ejecuta) costó un 36 % menos que solo Opus con el
mismo resultado; el equipo con Opus orquestando subagentes costó igual o más (+54 % en una tarea mediana),
porque cada subagente arranca con 30-45k tokens. Por eso `models on` usa `opusplan` y el equipo es `--team`.

**Regla de enfoque:** toda función nueva debe **ahorrar tokens o hacerlos visibles**. Si no, no se hace
ahora. Las piezas existentes que no cumplen esto (pueblo retro, integraciones con otras IAs, equipo,
Slack, rebobinar) se mantienen, pero no se amplían.

Hoja de ruta del enfoque:
1. Tokens por agente y modelo en vivo (terminal y web).
2. Informe de ahorro: coste real frente a «todo con Opus».
3. Detector de bucles (mismas lecturas o el mismo comando fallido repetidos).
4. Presupuesto de tokens por tarea (aviso al 80 %, pausa al 100 %).
5. Router que aprende qué modelo resuelve bien cada tipo de tarea.

Plan de producto: https://claude.ai/artifact/9QD13NBd9nkLdYYZmcWDTU

## Principios (no negociables)

1. **Local primero.** Ningún dato sale del PC del usuario salvo que active la sincronización.
2. **Neutral entre proveedores.** Ninguna integración es de primera o de segunda clase.
3. **La especificación de eventos es el contrato.** Todo paquete habla `docs/spec/eventos.md`.
   Cambiarla exige: subir versión, actualizar tipos, adaptadores y tests de contrato.
4. **Control real, no decorativo.** Una política debe poder bloquear de verdad a un agente
   (respuesta del hook PreToolUse), no solo mostrarlo.
5. **Solo se aprende lo verificado.** Una lección se guarda únicamente si la corrección pasó
   pruebas; cada lección guarda origen, evidencia y puntuación.
6. **Nunca romper al agente del usuario.** Si AgentCity falla o no está corriendo, los hooks
   salen en <50 ms sin bloquear y sin error visible.
7. **Secretos fuera.** Filtrar tokens, claves y .env antes de guardar o mostrar cualquier evento.

## Monorepo

pnpm workspaces + Turborepo, TypeScript estricto, Node 22.13+ (el engine usa `node:sqlite`).

```
packages/
  spec/          tipos y validación (zod) de la especificación de eventos — fuente de verdad
  engine/        motor local: hub WebSocket, políticas, memoria (SQLite), almacén de repeticiones
  adapters/
    claude-code/ hooks (PreToolUse, PostToolUse, SessionStart, Stop, SubagentStop)
    cursor/      hooks + config MCP
    codex/       (fase 2)
    gemini/      (fase 2)
    proxy/       proxy compatible con APIs de OpenAI y Anthropic
    sdk/         SDK para agentes propios + exportador OpenTelemetry
  mcp-server/    herramientas MCP: consultar_memoria, recordar, pedir_aprobacion, reportar_paso, reportar_plan
  cli/           agentcity init | start | status | memory | policy | models | uninstall
  ui-core/       estado compartido de la UI (store, suscripción al engine, línea de tiempo)
  world-retro/   pueblo retro de 4 tonos en canvas 2D (mapa de casillas, sprites, cuadro de diálogo)
  ui-2d/         vista 2D web y TUI (Ink)
apps/
  web/           Next.js (export estático) que sirve world-retro y ui-2d; lo empaqueta el cli
  docs/          sitio de documentación
```

## Comandos

```
pnpm install
pnpm dev            # engine + web en modo desarrollo
pnpm test           # vitest en todos los paquetes
pnpm test:contract  # tests de contrato de cada adaptador contra spec
pnpm lint && pnpm typecheck
pnpm build
```

## Convenciones

- Código e identificadores en inglés; textos de UI con i18n (es y en desde el día 1).
- Cada paquete exporta su API pública desde `src/index.ts`; nada importa rutas internas de otro paquete.
- Rutas con `os.homedir()` y `path.join`. Probar en Windows, macOS y Linux (CI con matriz).
- Datos locales en `~/.agentcity/` (memory.db, replays/, config.json, backups/).
- Puerto por defecto del engine: 4317 (`AGENTCITY_PORT`).
- `init` hace backup antes de tocar cualquier config ajena; `uninstall` la restaura.
- Commits con Conventional Commits; changesets para versionar paquetes publicados.
- Un PR por funcionalidad, con tests. No mezclar refactors con funcionalidades.

## Cómo trabajar en este repo

- Para tareas grandes: modo plan primero, luego ejecutar.
- Usar los subagentes de `.claude/agents/` para su especialidad.
- `/fase <n>` muestra el alcance y los criterios de salida de una fase del roadmap.
- Antes de dar algo por terminado: `pnpm lint && pnpm typecheck && pnpm test`.

## Estado actual

Fases 0 a 4 completas. La ciudad 3D se reemplazó por el pueblo retro (`world-retro`).
La memoria solo acepta lecciones de agentes con una ejecución de tests aprobada registrada
por el engine, y `agentcity models on` configura `opusplan` (Opus planifica, Sonnet ejecuta); `--team` activa subagentes.
