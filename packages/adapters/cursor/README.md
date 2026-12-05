# @agent-city/adapter-cursor

Conecta Cursor con AgentCity mediante hooks y registra el servidor MCP de AgentCity.

Documentación oficial consultada (2026-11-27):
- Hooks: https://cursor.com/docs/agent/hooks
- MCP: https://cursor.com/docs/context/mcp

## Qué instala

- `~/.cursor/hooks.json` (`version: 1`): una entrada `agentcity-cursor-hook <evento>` para
  sessionStart, sessionEnd, beforeSubmitPrompt, before/afterShellExecution, before/afterMCPExecution,
  beforeReadFile, afterFileEdit, subagentStart, subagentStop y stop. Las entradas del usuario se conservan.
- `~/.cursor/mcp.json`: `mcpServers.agentcity = { type: "stdio", command: "agentcity-mcp", args: [] }`.

Backup en `~/.agentcity/backups/cursor/` (o `$AGENTCITY_HOME/backups`). `uninstallCursor` restaura byte a byte.

## Comportamiento del hook

- Eventos de permiso (`before*`, `preToolUse`, `subagentStart`): `POST /hooks/pre-tool`; un `deny` del engine
  se responde `{ "permission": "deny", "user_message", "agent_message" }`.
- Resto: `POST /events` sin bloquear.
- Engine caído, timeout de conexión (40 ms) o cualquier error: `{ "permission": "allow" }` (o `{ "continue": true }`
  para beforeSubmitPrompt) y exit 0. Siempre se emite JSON válido en hooks de permiso, porque Cursor bloquea la acción
  si recibe JSON inválido.
- Nunca se envía contenido de archivos ni salidas de herramientas; prompts truncados a 120 caracteres y filtrados.

## API

`translate(event, input)`, `runHook(event, raw, opts)`, `installCursor({ cursorDir?, backupDir?, hookCommand?, mcpCommand? })`,
`uninstallCursor({ cursorDir?, backupDir? })`.

`pnpm test`, `pnpm test:contract` (fixtures en `test/fixtures`, validados con `parseEvent`).
