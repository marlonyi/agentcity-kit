# Quick start

Requirements: Node 22.13 or later.

The package is `@agentcity/cli`; once installed (`npm install -g @agentcity/cli`), the command is `agentcity`.

```bash
npx @agentcity/cli init     # detects your agents, backs up their config and installs the hooks
npx @agentcity/cli start    # local engine at http://127.0.0.1:4317 + web UI
```

- `init` detects Claude Code and Cursor, **backs up** their config to `~/.agentcity/backups/` before touching it, and installs the hooks.
- `start [--port N] [--open]` starts the engine (on `127.0.0.1` only) and serves the web UI when available. Default port `4317` (`AGENTCITY_PORT`).
- `status` shows engine health, sessions and pending approvals.

## Other commands

```text
agentcity memory list | search <q> | add <text> --evidence <e> [--project p] [--tag t]
agentcity policy list | add --decision allow|deny|ask [--action re] [--category c] [--target re] [--description d] | rm <id>
agentcity approve <id> | deny <id> [--reason r]
```

## Uninstall

```bash
npx @agentcity/cli uninstall
```

Restores the most recent backups of your agents' configuration exactly. Your local data stays in `~/.agentcity/` (`memory.db`, `replays/`, `config.json`, `backups/`) until you delete it.
