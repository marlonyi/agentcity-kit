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

## Team memory (through git)

```bash
agentcity memory share <id> [--dir repo]     # writes the lesson to <repo>/.agentcity/team-lessons.jsonl
agentcity memory pull [--dir repo] [--yes]   # imports the team lessons you do not have yet
```

- Only verified lessons are shared. The file holds text, tags, project, evidence, source tool and date; **no** session or agent ids, no scores.
- Secrets are redacted on write and on read.
- `pull` treats the file as untrusted data: it skips malformed or oversized lines, shows every lesson and asks for confirmation (unless `--yes`). Imported lessons carry the `team` tag and `team` source.
- There is no server: the file travels with the project's git history and is reviewed in pull requests like any other change.

## Memory learns from results

- **Brief at start:** when a Claude Code session opens, the hook hands it the project's 5 best lessons in a few lines. With no lessons it adds nothing.
- **Automatic scoring:** a lesson an agent received gains a point when that project's tests pass and loses one after 3 failures in a row.
- **Proposals:** when the engine sees "test fails → files change → test passes", it proposes a lesson; the agent that fixed it accepts it with the `aceptar_propuesta` MCP tool, writing the cause in one sentence (only in its project, within the hour, never for something it broke on purpose). You can also accept or discard it in the Memory tab.
- **Daily cleanup:** duplicates, lessons at score 0 after 3 uses and lessons unused for 90 days are archived (never deleted). Agents stop receiving them; you still see them.
