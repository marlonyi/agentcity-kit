# @agent-city/adapter-gemini

Conecta Gemini CLI (Google) con AgentCity mediante hooks y registra el servidor MCP de AgentCity.

Documentación oficial consultada (2026-11-27):
- Hooks: https://geminicli.com/docs/hooks/ y https://geminicli.com/docs/hooks/reference
- MCP / settings: https://geminicli.com/docs/tools/mcp-server/

Nota: la documentación indica que Gemini CLI fue sustituido por Antigravity CLI el 18-06-2026; el formato
de hooks y `mcpServers` de `~/.gemini/settings.json` sigue documentado y es el que usa este adaptador.

## Capacidades

| | |
|---|---|
| Observar | Sí: SessionStart, SessionEnd, BeforeAgent, AfterAgent, BeforeTool, AfterTool, Notification |
| Bloquear | Sí, en `BeforeTool` con salida 0 y `{"decision":"deny","reason":...}` |
| Preguntar al usuario | No: los hooks sólo documentan `allow` / `deny` (`block` es alias) |

- Engine caído: salida 0, stdout vacío, < 50 ms.
- `allow` de una política: sin salida, para no saltarse la confirmación propia de Gemini.
- Engine conectado sin decisión a tiempo: `deny` con "AgentCity no recibió decisión a tiempo".

## Qué instala

`~/.gemini/settings.json`: en `hooks.<Evento>` un grupo `{ matcher: "*", hooks: [{ name: "agentcity", type: "command",
command: "agentcity-gemini-hook <Evento>", timeout }] }` (timeout en ms; BeforeTool 330000) y
`mcpServers.agentcity = { command: "agentcity-mcp", args: [] }`. El resto de ajustes y hooks del usuario se conservan.

## API

`installGemini({ geminiDir?, backupDir?, hookCommand?, mcpCommand?, mcpArgs? })`, `uninstallGemini({ geminiDir?, backupDir? })`,
`verifyGemini({ geminiDir? })`, `translate`, `runHook`. Backup en `<backupDir>/gemini`, restauración byte a byte.

## Pruebas

`pnpm --filter @agent-city/adapter-gemini test` y `test:contract`.
