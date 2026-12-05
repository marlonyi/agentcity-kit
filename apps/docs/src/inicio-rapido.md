# Inicio rápido

Requisitos: Node 22.13 o superior.

El paquete se llama `@agent-city/cli`; si lo instalas (`npm install -g @agent-city/cli`), el comando es `agentcity`.

```bash
npx @agent-city/cli init     # detecta tus agentes, hace backup y conecta los hooks
npx @agent-city/cli start    # engine local en http://127.0.0.1:4317 + interfaz web
```

- `init` detecta Claude Code y Cursor, hace **backup** de su configuración en `~/.agentcity/backups/` antes de tocarla e instala los hooks.
- `start [--port N] [--open]` arranca el engine (solo en `127.0.0.1`) y sirve la interfaz web si está disponible. Puerto por defecto `4317` (variable `AGENTCITY_PORT`).
- `status` muestra la salud del engine, las sesiones y las aprobaciones pendientes.

## Todos los comandos

| Comando | Qué hace |
|---|---|
| **Empezar** | |
| `agentcity init` | Detecta tus agentes, **respalda** su configuración y conecta los hooks y el MCP de memoria |
| `agentcity start [--port N] [--open]` | Arranca el motor local (`127.0.0.1:4317`) y la interfaz web |
| `agentcity status` | Salud del motor, sesiones y aprobaciones pendientes |
| `agentcity tui [--demo]` | Vista en vivo **en esta terminal**: agentes, modelos, tokens y ahorro |
| `agentcity uninstall` | **Restaura** tu configuración original (hooks, MCP, modelos) |
| **Gastar menos tokens** | |
| `agentcity models on` | Claude Code usa `opusplan`: Opus planifica y Sonnet ejecuta (−36 % medido) |
| `agentcity models on --team` | Avanzado: Opus orquesta subagentes Sonnet (trabaja) y Haiku (lee) |
| `agentcity models off` · `status` | Desactiva y restaura tu modelo anterior · muestra el modo actual |
| `agentcity budget <tokens>` | Presupuesto por sesión (ej. `500k`, `1.5M`): al llegar, el agente se detiene y resume |
| `agentcity budget off` · `status` | Quita el presupuesto · muestra el actual |
| **Controlar** | |
| `agentcity policy list` | Lista las políticas |
| `agentcity policy add --decision allow\|deny\|ask [--action re] [--category c] [--target re] [--description d]` | Añade una política |
| `agentcity policy rm <id>` | Elimina una política |
| `agentcity approve <id>` · `deny <id> [--reason r]` | Decide una aprobación pendiente desde la terminal |
| `agentcity start --mobile [--mobile-port N]` | QR para aprobar desde el móvil en tu red local |
| `agentcity slack setup --channel C… --approver U…` · `status` · `off` | Aprobar o denegar desde Slack (Socket Mode) |
| **Memoria** | |
| `agentcity memory list` · `search <q>` | Lista o busca lecciones verificadas |
| `agentcity memory add <texto> --evidence <e> [--project p] [--tag t]` | Añade una lección (exige evidencia) |
| `agentcity memory edit <id> [--text t] [--tags a,b] [--project p]` · `rm <id> [--yes]` | Edita o borra (la evidencia nunca se edita) |
| `agentcity memory share <id> [--dir repo]` · `pull [--dir repo] [--yes]` | Memoria de equipo vía git |
| **Equipo** | |
| `agentcity start --team [--team-name N] [--team-port P]` | Comparte tus agentes en la red local |
| `agentcity team add <enlace>` · `list` · `rm <nombre>` | Ve los agentes de tus compañeros |
| `agentcity sync join <url> --token <t>` · `status` · `leave` | Conecta al servidor de equipo autohospedado (SSO) |
| `agentcity server start` | Arranca el servidor de equipo autohospedado |
| **Auditoría e integraciones** | |
| `agentcity audit export [--from d] [--to d] [--session id] [--format json\|jsonl\|csv] [--out f]` · `verify` | Exporta o verifica el registro de auditoría encadenado |
| `agentcity integrations list` · `enable <github\|slack\|otel> --target <x>` · `disable <id>` | Integraciones opcionales (desactivadas por defecto) |
| `agentcity share github <sesión> --pr <n>` | Publica la tarjeta de sesión en un PR |
| `agentcity export otel <sesión> [--endpoint url]` | Envía la sesión como trazas OTLP |
| `agentcity spec check <eventos.jsonl\|->` · `spec schema` | Comprueba que una herramienta emite eventos válidos |
| `agentcity pack search [q]` · `install <id\|archivo\|url> [--yes]` · `list` · `remove <id>` | Paquetes de políticas y temas |

Variables: `AGENTCITY_PORT` (puerto, 4317), `AGENTCITY_HOME` (datos, `~/.agentcity`), `AGENTCITY_LOOP_GUARD=0` (desactiva el detector de bucles).

## Ejecutar desde el código fuente

Si clonaste el repo y no instalaste el paquete, el comando es `node packages/cli/dist/bin.js`:

```bash
pnpm install && pnpm build
node packages/cli/dist/bin.js init
node packages/cli/dist/bin.js start
```

Para escribir solo `agentcity` (Git Bash, macOS o Linux):

```bash
echo 'alias agentcity="node ~/agentcity-kit/agentcity-kit/packages/cli/dist/bin.js"' >> ~/.bashrc
source ~/.bashrc
```

Después de cambiar código: `pnpm build` y reinicia el motor (`Ctrl+C` y `agentcity start`).

## Desinstalar

```bash
npx @agent-city/cli uninstall
```

Restaura exactamente los backups más recientes de la configuración de tus agentes. Tus datos locales siguen en `~/.agentcity/` (`memory.db`, `replays/`, `config.json`, `backups/`) hasta que los borres.
