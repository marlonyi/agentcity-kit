# Introduction and principles

**Watch your agents work. Correct them live. Prove they learn.**

AgentCity is the local control room for coding agents (Claude Code, Cursor, Codex, Gemini CLI, ChatGPT and your own agents). It connects to the agent, shows what it does live (timeline and Intent Map in the 2D view; 3D city and TUI), lets you control it (approve, pause, prune) and stores only verified lessons, shared across AIs via MCP. Open core, MIT licensed.

::: info Status
Phase 0 (Validate): event spec v0.1, minimal engine, Claude Code adapter and 2D view with timeline and approval gate. The Cursor adapter, proxy, SDK and MCP server also exist. Codex and Gemini CLI are in development.
:::

## Principles

1. **Local first.** No data leaves the user's machine unless they enable sync.
2. **Provider neutral.** No integration is first or second class.
3. **The event spec is the contract.** Every package speaks the [Agent Activity Protocol](./specification). Changing it requires a version bump and updated types, adapters and contract tests.
4. **Real control, not decoration.** A policy can really block an agent (PreToolUse hook response).
5. **Only verified things are learned.** A lesson is stored only if the fix passed tests, with source, evidence and score.
6. **Never break the user's agent.** If AgentCity fails or is not running, hooks exit in under 50 ms without blocking and without visible errors.
7. **Secrets out.** Tokens, keys and `.env` files are redacted before any event is stored or shown.

## Pieces

| Package | Role |
|---|---|
| `@agent-city/spec` | Event types and validation (zod): source of truth |
| `@agent-city/engine` | Local engine: HTTP + WebSocket, policies, memory (SQLite), replays |
| `@agent-city/adapter-claude-code`, `@agent-city/adapter-cursor` | Per-agent hooks |
| `@agent-city/proxy` | Proxy compatible with the OpenAI and Anthropic APIs |
| `@agent-city/sdk` | SDK for custom agents + OpenTelemetry exporter |
| `@agent-city/mcp-server` | MCP tools for memory, approval and reporting |
| `agentcity` (CLI) | `init`, `start`, `status`, `memory`, `policy`, `approve`/`deny`, `uninstall` |
