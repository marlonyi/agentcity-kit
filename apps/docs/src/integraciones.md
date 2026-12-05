# Integraciones

Todas las integraciones emiten eventos del [Agent Activity Protocol](./especificacion) hacia el engine local. Ninguna es de primera o de segunda clase.

## Claude Code

Paquete `@agent-city/adapter-claude-code`. `agentcity init` lo instala en `~/.claude/settings.json` con una fusión idempotente (nuestras entradas se identifican por `agentcity-hook` en el comando).

- `agentcity-hook PreToolUse` llama a `POST /hooks/pre-tool` y responde con `hookSpecificOutput.permissionDecision` (`allow` o `deny`): una política bloquea de verdad.
- Si el engine no acepta la conexión en 40 ms, el hook sale con código 0 en silencio y Claude Code sigue su flujo normal de permisos.
- El resto de eventos va a `POST /events` sin esperar. Siempre exit 0, nunca stderr.

Mapeo: PreToolUse → `step.start`; PostToolUse → `step.end` (+ `plan.update` para TodoWrite); SessionStart → `session.start`; SessionEnd → `session.end`; Stop → `metric`; SubagentStop → `handoff`; UserPromptSubmit / Notification → `step.end` (communicate).

## Cursor

Paquete `@agent-city/adapter-cursor`. Instala:

- `~/.cursor/hooks.json` (`version: 1`) con `agentcity-cursor-hook <evento>` para sessionStart, sessionEnd, beforeSubmitPrompt, before/afterShellExecution, before/afterMCPExecution, beforeReadFile, afterFileEdit, subagentStart, subagentStop y stop. Las entradas del usuario se conservan.
- `~/.cursor/mcp.json` con `mcpServers.agentcity` (stdio, `agentcity-mcp`).

Los eventos de permiso pasan por `/hooks/pre-tool`; un `deny` se responde con `{ "permission": "deny", ... }`. Con el engine caído o ante cualquier error responde `{ "permission": "allow" }` (o `{ "continue": true }` en beforeSubmitPrompt), siempre con JSON válido. Nunca envía contenido de archivos ni salidas de herramientas; los prompts se truncan a 120 caracteres y se filtran. Backup en `~/.agentcity/backups/cursor/`; la desinstalación restaura byte a byte.

## Proxy OpenAI / Anthropic

Paquete `@agent-city/proxy`: proxy local en `127.0.0.1:4318` compatible con `/v1/chat/completions` y `/v1/responses` (OpenAI) y `/v1/messages` (Anthropic), con streaming SSE en paso directo.

```bash
agentcity-proxy --port 4318
OPENAI_BASE_URL=http://127.0.0.1:4318/v1
ANTHROPIC_BASE_URL=http://127.0.0.1:4318
```

Upstreams configurables con `AGENTCITY_OPENAI_UPSTREAM` / `AGENTCITY_ANTHROPIC_UPSTREAM`. La cabecera opcional `x-agentcity-session` agrupa llamadas en una sesión (no se reenvía). Emite `step.start`/`step.end` con `action: 'llm.call'`, modelo, duración y coste estimado, y un `step.end` por cada llamada a herramienta de la respuesta. Nunca registra cabeceras ni cuerpos. Si el engine no responde, descarta los eventos y sigue funcionando.

## SDK para agentes propios

Paquete `@agent-city/sdk`.

```ts
import { createAgentCity } from '@agent-city/sdk';

const ac = createAgentCity({ tool: 'my-agent', project: 'demo' });
ac.sessionStart();
await ac.step('Bash', { target: 'pnpm test', category: 'test' }, () => runTests());
if ((await ac.requestApproval({ action: 'Bash', target: 'git push --force' })) === 'allow') {
  // ...
}
await ac.sessionEnd();
```

También ofrece `plan`, `handoff`, `metric`, `lesson.recall`, `lesson.write`, `emit` y `flush`. Si el engine no es accesible, `requestApproval` devuelve `allow` por defecto (`failOpen`). `toOtelSpans` y `exportOtlp` exportan los eventos como trazas OpenTelemetry (OTLP).

## MCP

`@agent-city/mcp-server` (stdio) funciona con cualquier cliente MCP. Herramientas: `consultar_memoria`, `recordar`, `pedir_aprobacion`, `reportar_paso`, `reportar_plan`. Ver [Memoria verificada](./memoria).

```bash
claude mcp add agentcity -e AGENTCITY_SOURCE=claude-code -- npx -y @agent-city/mcp-server
```

Para Cursor, ChatGPT u otros clientes que lanzan servidores stdio, usa `npx -y @agent-city/mcp-server` (o `agentcity-mcp`) y define `AGENTCITY_SOURCE` con el nombre del cliente. Si el cliente solo acepta MCP remoto (HTTP), por ahora hace falta un puente stdio→HTTP local.

## En desarrollo

- **Codex**: adaptador en desarrollo.
- **Gemini CLI**: adaptador en desarrollo.

Mientras tanto se pueden conectar mediante el servidor MCP o el proxy.

## Aprobar desde Slack (Socket Mode)

Desactivado por defecto. Publica cada aprobación pendiente en un canal con botones **Permitir** y **Denegar**. Usa
**Socket Mode**: el motor abre una conexión **saliente** hacia Slack, así que tu PC no necesita URL pública ni túnel.

1. En <https://api.slack.com/apps> crea una app ("From scratch") en tu espacio de trabajo.
2. **Socket Mode** → actívalo y crea un *app-level token* con el permiso `connections:write` (empieza por `xapp-`).
3. **Interactivity & Shortcuts** → actívalo (con Socket Mode no hace falta URL).
4. **OAuth & Permissions** → añade el permiso de bot `chat:write`, instala la app y copia el *Bot User OAuth Token* (`xoxb-`).
5. Invita al bot al canal (`/invite @tu-app`) y copia el **id** del canal (detalles del canal → final de *Acerca de*).
6. En tu PC:

```bash
agentcity slack setup --channel C0123456789 --approver U0AAAAAAA --approver U0BBBBBBB
export AGENTCITY_SLACK_APP_TOKEN=xapp-…   # PowerShell: $env:AGENTCITY_SLACK_APP_TOKEN="xapp-…"
export AGENTCITY_SLACK_BOT_TOKEN=xoxb-…
agentcity start                           # "Aprobación por Slack ACTIVA…"
agentcity slack status                    # conexión en vivo / error
```

- **Solo deciden los aprobadores** (`--approver`, id de miembro `U…`): estar en el canal no basta. Los clics de otras
  personas se ignoran. La decisión se audita como `by: slack:<id>`.
- Los **tokens solo viven en el entorno**: nunca se escriben en `config.json` ni aparecen en registros o respuestas.
- A Slack solo llega la herramienta, el proyecto, la acción y el destino **sin secretos y recortado** (300 caracteres);
  el texto se escapa para que no pueda mencionar a nadie ni crear enlaces.
- El mensaje se actualiza con el resultado decida quien decida (Slack, el PC, el móvil o el plazo máximo).
- `agentcity slack off` lo desactiva. Es independiente del aviso por *incoming webhook* de `agentcity integrations`.
