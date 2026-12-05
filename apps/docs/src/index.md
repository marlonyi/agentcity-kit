# Introducción y principios

**Ve a tus agentes trabajar. Corrígelos en vivo. Comprueba que aprenden.**

AgentCity es la sala de control local para agentes de código (Claude Code, Cursor, Codex, Gemini CLI, ChatGPT y agentes propios). Se conecta al agente, muestra lo que hace en vivo (línea de tiempo y Mapa de Intención en la vista 2D; ciudad 3D y TUI), deja controlarlo (aprobar, pausar, podar) y guarda solo lecciones verificadas, compartidas entre IAs vía MCP. Es open core con licencia MIT.

::: info Estado
Fase 0 (Validar): especificación de eventos v0.1, engine mínimo, adaptador de Claude Code y vista 2D con línea de tiempo y puerta de aprobación. Además ya existen el adaptador de Cursor, el proxy, el SDK y el servidor MCP. Codex y Gemini CLI están en desarrollo.
:::

## Principios

1. **Local primero.** Ningún dato sale del PC del usuario salvo que active la sincronización.
2. **Neutral entre proveedores.** Ninguna integración es de primera o de segunda clase.
3. **La especificación de eventos es el contrato.** Todo paquete habla el [Agent Activity Protocol](./especificacion). Cambiarla exige subir versión y actualizar tipos, adaptadores y tests de contrato.
4. **Control real, no decorativo.** Una política puede bloquear de verdad a un agente (respuesta del hook PreToolUse).
5. **Solo se aprende lo verificado.** Una lección se guarda únicamente si la corrección pasó pruebas, con origen, evidencia y puntuación.
6. **Nunca romper al agente del usuario.** Si AgentCity falla o no está corriendo, los hooks salen en menos de 50 ms sin bloquear y sin error visible.
7. **Secretos fuera.** Tokens, claves y `.env` se filtran antes de guardar o mostrar cualquier evento.

## Piezas

| Paquete | Función |
|---|---|
| `@agent-city/spec` | Tipos y validación (zod) de los eventos: fuente de verdad |
| `@agent-city/engine` | Motor local: HTTP + WebSocket, políticas, memoria (SQLite), repeticiones |
| `@agent-city/adapter-claude-code`, `@agent-city/adapter-cursor` | Hooks de cada agente |
| `@agent-city/proxy` | Proxy compatible con las APIs de OpenAI y Anthropic |
| `@agent-city/sdk` | SDK para agentes propios + exportador OpenTelemetry |
| `@agent-city/mcp-server` | Herramientas MCP de memoria, aprobación y reporte |
| `agentcity` (CLI) | `init`, `start`, `status`, `memory`, `policy`, `approve`/`deny`, `uninstall` |
