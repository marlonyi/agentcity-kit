# @agent-city/adapter-codex

Conecta Codex CLI (OpenAI) con AgentCity mediante hooks y registra el servidor MCP de AgentCity.

Documentación oficial consultada (2026-11-27):
- Hooks: https://developers.openai.com/codex/hooks (redirige a https://learn.chatgpt.com/docs/hooks)
- MCP: https://developers.openai.com/codex/mcp (redirige a https://learn.chatgpt.com/docs/extend/mcp?surface=cli)

## Capacidades

| | |
|---|---|
| Observar | Sí: SessionStart, SessionEnd, UserPromptSubmit, PreToolUse, PostToolUse, SubagentStart, SubagentStop, Stop |
| Bloquear | Sí, en `PreToolUse` con `hookSpecificOutput.permissionDecision: "deny"` |
| Preguntar al usuario | No: Codex marca `"ask"` en PreToolUse como hook fallido y deja pasar la herramienta |

- Engine caído: el hook sale con código 0 y sin salida en < 50 ms.
- `allow` de una política (o aprobación humana): sin salida; las aprobaciones y el sandbox propios de Codex siguen aplicando.
- Engine conectado sin decisión a tiempo: `deny` con el motivo "AgentCity no recibió decisión a tiempo"
  (como Codex no admite `ask`, no se deja pasar en silencio).
- Codex exige revisar y confiar en los hooks no gestionados: tras `agentcity init`, abre `/hooks` en Codex una vez.

## Qué instala

- `~/.codex/hooks.json` (o `$CODEX_HOME`): un grupo `agentcity-codex-hook <evento>` por evento;
  timeouts en segundos (PreToolUse 330 s, SessionEnd 2 s porque el máximo es 3 s). Los hooks del usuario se conservan.
- `~/.codex/config.toml`: se añade al final un bloque delimitado por comentarios con
  `[mcp_servers.agentcity]` (`command = "agentcity-mcp"`). El resto del archivo no se re-serializa.
  Si el usuario ya define `mcp_servers.agentcity`, no se toca. Se valida con smol-toml antes y después.

## API

`installCodex({ codexDir?, backupDir?, hookCommand?, mcpCommand?, mcpArgs? })`, `uninstallCodex({ codexDir?, backupDir? })`,
`verifyCodex({ codexDir? })`, `translate(event, input)`, `runHook(event, raw, opts)`.

El backup va a `<backupDir>/codex` (por defecto `~/.agentcity/backups/codex`) y `uninstallCodex` lo restaura byte a byte;
sin backup, elimina sólo las entradas de AgentCity.

## Pruebas

`pnpm --filter @agent-city/adapter-codex test` y `test:contract` (fixtures en `test/fixtures`).
