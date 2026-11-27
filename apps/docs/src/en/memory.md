# Verified memory

Principle 5: **only verified things are learned**. The engine rejects (`400`) any lesson without `verified: true`, without non-empty `evidence`, without `text` or without `source.tool`. Each lesson stores its source, evidence, score (starts at 1) and use count. It lives in `~/.agentcity/memory.db` (SQLite) and searches are ordered by score and uses.

## MCP tools

| Tool | What it does |
|---|---|
| `consultar_memoria` `{query, project?}` | Searches verified lessons (`GET /lessons`) |
| `recordar` `{text, evidence, verified, tags?, project?}` | Stores a lesson. Only if `verified=true` and `evidence` describes the tests that passed |

`evidence` must describe the passing test run (command and result), e.g. `pnpm test: 42 passed`.

## CLI and SDK

```bash
agentcity memory list
agentcity memory search "vitest windows"
agentcity memory add "Use path.join for paths" --evidence "pnpm test: 12 passed" --tag windows
```

With the SDK: `ac.lesson.recall(query, project?)` and `ac.lesson.write({ text, evidence, verified: true })`.
