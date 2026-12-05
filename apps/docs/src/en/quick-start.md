# Quick start

Requirements: Node 22.13 or later.

The package is `@agent-city/cli`; once installed (`npm install -g @agent-city/cli`), the command is `agentcity`.

```bash
npx @agent-city/cli init     # detects your agents, backs up their config and installs the hooks
npx @agent-city/cli start    # local engine at http://127.0.0.1:4317 + web UI
```

- `init` detects Claude Code and Cursor, **backs up** their config to `~/.agentcity/backups/` before touching it, and installs the hooks.
- `start [--port N] [--open]` starts the engine (on `127.0.0.1` only) and serves the web UI when available. Default port `4317` (`AGENTCITY_PORT`).
- `status` shows engine health, sessions and pending approvals.

## All commands

| Command | What it does |
|---|---|
| **Get started** | |
| `agentcity init` | Detects your agents, **backs up** their config and installs the hooks and the memory MCP |
| `agentcity start [--port N] [--open]` | Starts the local engine (`127.0.0.1:4317`) and the web UI |
| `agentcity status` | Engine health, sessions and pending approvals |
| `agentcity tui [--demo]` | Live view **in this terminal**: agents, models, tokens and savings |
| `agentcity uninstall` | **Restores** your original config (hooks, MCP, models) |
| **Spend fewer tokens** | |
| `agentcity models on` | Claude Code uses `opusplan`: Opus plans, Sonnet executes (−36 % measured) |
| `agentcity models on --team` | Advanced: Opus orchestrates Sonnet (works) and Haiku (reads) subagents |
| `agentcity models off` · `status` | Turns it off and restores your previous model · shows the mode |
| `agentcity budget <tokens>` | Budget per session (e.g. `500k`, `1.5M`): when reached the agent stops and summarises |
| `agentcity budget off` · `status` | Removes the budget · shows it |
| **Control** | |
| `agentcity policy list` · `add --decision allow\|deny\|ask [...]` · `rm <id>` | Manage policies |
| `agentcity approve <id>` · `deny <id> [--reason r]` | Decide a pending approval from the terminal |
| `agentcity start --mobile [--mobile-port N]` | QR to approve from your phone on your LAN |
| `agentcity slack setup --channel C… --approver U…` · `status` · `off` | Approve or deny from Slack (Socket Mode) |
| **Memory** | |
| `agentcity memory list` · `search <q>` · `add <text> --evidence <e>` | Verified lessons |
| `agentcity memory edit <id>` · `rm <id>` · `share <id>` · `pull` | Edit, delete, share via git |
| **Team** | |
| `agentcity start --team` · `team add <link>` · `list` · `rm <name>` | Team city on your LAN |
| `agentcity sync join <url> --token <t>` · `status` · `leave` · `server start` | Self-hosted team server (SSO) |
| **Audit and integrations** | |
| `agentcity audit export [...]` · `verify` | Export or verify the hash-chained audit log |
| `agentcity integrations list` · `enable <github\|slack\|otel> --target <x>` · `disable <id>` | Optional integrations (off by default) |
| `agentcity share github <session> --pr <n>` · `export otel <session>` | Session card to a PR · OTLP traces |
| `agentcity spec check <events.jsonl>` · `pack search\|install\|list\|remove` | Event validator · policy/theme packs |

Variables: `AGENTCITY_PORT` (4317), `AGENTCITY_HOME` (`~/.agentcity`), `AGENTCITY_LOOP_GUARD=0` (turns the loop guard off).

## Uninstall

```bash
npx @agent-city/cli uninstall
```

Restores the most recent backups of your agents' configuration exactly. Your local data stays in `~/.agentcity/` (`memory.db`, `replays/`, `config.json`, `backups/`) until you delete it.
