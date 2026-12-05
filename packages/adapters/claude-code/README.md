# @agent-city/adapter-claude-code

Claude Code hooks adapter for AgentCity. Translates Claude Code hook payloads into the
AgentCity event spec (`docs/spec/eventos.md`, v0.1) and lets engine policies really block a tool call.

Reference (hook stdin format, `hookSpecificOutput.permissionDecision` allow/deny/ask, exit codes):
https://code.claude.com/docs/en/hooks (formerly https://docs.claude.com/en/docs/claude-code/hooks), checked 2026-11-27.

- `agentcity-hook <EventName>`: reads stdin JSON, posts to the local engine (127.0.0.1:4317 or `AGENTCITY_PORT`).
  - `PreToolUse`: `POST /hooks/pre-tool`; prints `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow|deny","permissionDecisionReason":...}}`.
    If the engine does not accept the connection in `HOOK_CONNECT_TIMEOUT_MS` it exits 0 silently (normal Claude Code permission flow).
  - Other events: `POST /events`, fire-and-forget. Always exit 0, never stderr.
- `translate(hookInput)`: pure mapping to `AgentEvent[]`.
- `installHooks(settingsPath)` / `uninstallHooks(settingsPath)` / `verifyHooks(settingsPath)`: idempotent merge into
  `~/.claude/settings.json`; our entries are identified by `agentcity-hook` in the command.

Event mapping: PreToolUse -> step.start, PostToolUse -> step.end (+ plan.update for TodoWrite), SessionStart -> session.start,
SessionEnd -> session.end, Stop -> metric, SubagentStop -> handoff, UserPromptSubmit / Notification -> step.end (communicate).

`pnpm test:contract` validates every fixture in `test/fixtures/` against `parseEvent`.
