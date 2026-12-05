# Spend fewer tokens

AgentCity cuts what your Claude Code agents spend in four ways, and shows the result live.

## 1. The right model: `models on`

```bash
agentcity models on        # Claude Code uses "opusplan": Opus plans, Sonnet executes
agentcity models status
agentcity models off       # restores the model you had
```

Measured with the same task on clean copies of this repo (cost reported by Claude Code):

| Setup | Medium task | Large task | Quality |
|---|---|---|---|
| Opus only | $0.30 | $0.99 | tests 14/14 |
| `opusplan` (Sonnet executes) | — | **$0.63 (−36 %)** | tests 14/14 |
| Team: Opus orchestrates subagents | $0.45 (+54 %) | $0.98 (same) | tests 14/14 |

Delegating to subagents does not save on normal tasks: each subagent starts with 30-45k tokens of its own
instructions. That is why the team is optional (`agentcity models on --team`) and `opusplan` is the default.
It is two tasks: repeat the comparison with your own work in the savings panel.

## 2. See what each agent spends

`agentcity tui` (or the web UI at `http://127.0.0.1:4317`) shows per session the total by model, each agent's
model and tokens, and the savings line (actual cost vs everything on Opus). Tokens come from the local log Claude
Code writes in `~/.claude/projects/`; AgentCity only reads files inside `~/.claude` and nothing leaves your PC.
Cost is an estimate from public per-million-token prices.

## 3. Loop guard

When a command fails 3 times in a row, or a file is read 4 times without changing, the next identical call is
denied from the PreToolUse hook with a reason the agent reads. It nudges once, then lets it through. Turn it off
with `AGENTCITY_LOOP_GUARD=0`.

## 4. Budget per session

```bash
agentcity budget 500k      # also 1.5M or 200000
agentcity budget status
agentcity budget off
```

When reached, AgentCity denies tool calls and asks the agent to summarise what is done and what remains. Sessions
already open count only what they spend after the budget was set. Usage is read every 1.5 s, so a session can go
a few thousand tokens over before it stops.
