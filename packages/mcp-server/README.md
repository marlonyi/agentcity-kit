# @agent-city/mcp-server

Servidor MCP (stdio) de AgentCity. Lo puede usar cualquier cliente MCP. Habla con el engine local (`http://127.0.0.1:4317`)
y si el engine no está corriendo, devuelve un error legible y no se cae.

| Herramienta | Qué hace |
|---|---|
| `consultar_memoria` `{query, project?}` | Busca lecciones verificadas (`GET /lessons`) |
| `recordar` `{text, evidence, verified, tags?, project?}` | Guarda una lección. **Solo si `verified=true`** y `evidence` describe las pruebas que pasaron |
| `pedir_aprobacion` `{action, target, reason?}` | Pasa por la puerta de aprobación (`/hooks/pre-tool`) y devuelve `allow` / `deny` |
| `reportar_paso` `{action, category?, target?, status?, summary?}` | Emite `step.start` (sin `status`) o `step.end` |
| `reportar_plan` `{nodes}` | Emite `plan.update` |

**Sin herramientas para editar ni borrar memoria, a propósito.** La memoria es del usuario: un agente que pudiera
borrar o reescribir lecciones podría ocultar sus propios errores o envenenar lo que aprenden las demás IAs. Editar y
borrar (`PATCH`/`DELETE /lessons/:id`) solo se hace desde la UI o la CLI (`agentcity memory edit|rm`).

Entorno: `AGENTCITY_SOURCE` (herramienta de origen, por defecto `mcp`), `AGENTCITY_SESSION_ID` (si no está, se genera),
`AGENTCITY_AGENT_ID`, `AGENTCITY_PROJECT`, `AGENTCITY_PORT` / `AGENTCITY_URL`.

## Claude Code

```bash
claude mcp add agentcity -e AGENTCITY_SOURCE=claude-code -- npx -y @agent-city/mcp-server
```

o en `.mcp.json`:

```json
{ "mcpServers": { "agentcity": { "command": "npx", "args": ["-y", "@agent-city/mcp-server"], "env": { "AGENTCITY_SOURCE": "claude-code" } } } }
```

## Cursor (`~/.cursor/mcp.json`)

```json
{ "mcpServers": { "agentcity": { "command": "npx", "args": ["-y", "@agent-city/mcp-server"], "env": { "AGENTCITY_SOURCE": "cursor" } } } }
```

## ChatGPT u otros clientes MCP

Si el cliente lanza servidores stdio, usa el comando `agentcity-mcp` (o `npx -y @agent-city/mcp-server`) y define
`AGENTCITY_SOURCE` con el nombre del cliente (`chatgpt`, `gemini`, `codex`...). Si el cliente solo acepta MCP remoto
(HTTP), por ahora hace falta un puente stdio→HTTP local. El engine nunca se expone fuera de 127.0.0.1.

## Uso programático

```ts
import { createServer } from '@agent-city/mcp-server';
const { server } = createServer({ source: 'my-agent' });
```
