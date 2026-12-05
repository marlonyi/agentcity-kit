# @agent-city/cli

**Make your Claude Code agents spend fewer tokens.** AgentCity uses the right model for each phase (Opus plans,
Sonnet executes), stops loops and runaway sessions, and shows live what every agent does and what it costs.
Everything runs on your machine. [Leer en español](https://github.com/marlonyi/agentcity-kit#readme)

```bash
npx @agent-city/cli init      # backs up your Claude Code config, installs hooks and the memory MCP
npx @agent-city/cli start     # local engine + control room at http://127.0.0.1:4317
```

Or install it once: `npm install -g @agent-city/cli`, then use `agentcity`. Requires Node 22.13+.

## Save tokens

```bash
agentcity models on      # Claude Code uses "opusplan": Opus plans, Sonnet executes
agentcity budget 500k    # per-session budget: the agent stops and summarises when it is reached
agentcity tui            # live in your terminal: tokens per agent and model, and savings
```

Measured on the same task in clean copies of a repo (cost reported by Claude Code):

| Setup | Cost | Quality |
|---|---|---|
| Opus only | $0.99 | tests 14/14 |
| **`opusplan` (`models on`)** | **$0.63 (−36 %)** | tests 14/14 |
| Opus orchestrating subagents (`models on --team`) | $0.98 | tests 14/14 |

Two tasks, not a benchmark: the savings panel shows your own numbers.

Also built in:

- **Loop guard:** a command that failed 3 times in a row, or a file read 4 times without changes, is denied once
  with a reason the agent reads, so it changes approach instead of burning another round.
- **Verified memory:** lessons are stored only with proof of a passing test run the engine observed itself; each
  session starts with the project's best lessons in a few lines.
- **Real control:** policies and approvals block tool calls from the PreToolUse hook (`rm -rf` waits for you).

## Commands

| Command | What it does |
|---|---|
| `agentcity init` · `uninstall` | Install (with backups) · restore your original config |
| `agentcity start [--port N] [--open]` · `status` | Engine and web UI · health |
| `agentcity tui [--demo]` | Live view in the terminal |
| `agentcity models on [--team]` · `off` · `status` | Model setup for Claude Code |
| `agentcity budget <tokens>` · `off` · `status` | Token budget per session |
| `agentcity policy list` · `add` · `rm` | Allow / deny / ask policies |
| `agentcity approve <id>` · `deny <id>` | Decide pending approvals |
| `agentcity memory list` · `search` · `add` · `edit` · `rm` · `share` · `pull` | Verified lessons |
| `agentcity audit export` · `verify` | Hash-chained audit log |

Full list: `agentcity help` or the [documentation](https://github.com/marlonyi/agentcity-kit/tree/main/apps/docs/src/en).

## Privacy

Local first: events, memory and usage stay in `~/.agentcity/`. Token usage is read from the transcripts Claude Code
already writes in `~/.claude/`; nothing is sent anywhere unless you turn on an integration. Secrets are redacted
before any event is stored or shown.

MIT licensed.
