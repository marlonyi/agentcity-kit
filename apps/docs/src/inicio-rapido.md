# Inicio rápido

Requisitos: Node 22.13 o superior.

El paquete se llama `@agentcity/cli`; si lo instalas (`npm install -g @agentcity/cli`), el comando es `agentcity`.

```bash
npx @agentcity/cli init     # detecta tus agentes, hace backup y conecta los hooks
npx @agentcity/cli start    # engine local en http://127.0.0.1:4317 + interfaz web
```

- `init` detecta Claude Code y Cursor, hace **backup** de su configuración en `~/.agentcity/backups/` antes de tocarla e instala los hooks.
- `start [--port N] [--open]` arranca el engine (solo en `127.0.0.1`) y sirve la interfaz web si está disponible. Puerto por defecto `4317` (variable `AGENTCITY_PORT`).
- `status` muestra la salud del engine, las sesiones y las aprobaciones pendientes.

## Otros comandos

```text
agentcity memory list | search <q> | add <texto> --evidence <e> [--project p] [--tag t]
agentcity policy list | add --decision allow|deny|ask [--action re] [--category c] [--target re] [--description d] | rm <id>
agentcity approve <id> | deny <id> [--reason r]
```

## Desinstalar

```bash
npx @agentcity/cli uninstall
```

Restaura exactamente los backups más recientes de la configuración de tus agentes. Tus datos locales siguen en `~/.agentcity/` (`memory.db`, `replays/`, `config.json`, `backups/`) hasta que los borres.
