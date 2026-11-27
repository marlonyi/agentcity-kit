# Integrations

Every integration emits [Agent Activity Protocol](./specification) events to the local engine. None is first or second class.

## Claude Code

Package `@agentcity/adapter-claude-code`. `agentcity init` installs it into `~/.claude/settings.json` with an idempotent merge (our entries are identified by `agentcity-hook` in the command).

- `agentcity-hook PreToolUse` calls `POST /hooks/pre-tool` and answers with `hookSpecificOutput.permissionDecision` (`allow` or `deny`): a policy really blocks.
- If the engine does not accept the connection within 40 ms, the hook exits 0 silently and Claude Code follows its normal permission flow.
- Other events go to `POST /events`, fire-and-forget. Always exit 0, never stderr.

Mapping: PreToolUse → `step.start`; PostToolUse → `step.end` (+ `plan.update` for TodoWrite); SessionStart → `session.start`; SessionEnd → `session.end`; Stop → `metric`; SubagentStop → `handoff`; UserPromptSubmit / Notification → `step.end` (communicate).

## Cursor

Package `@agentcity/adapter-cursor`. It installs:

- `~/.cursor/hooks.json` (`version: 1`) with `agentcity-cursor-hook <event>` for sessionStart, sessionEnd, beforeSubmitPrompt, before/afterShellExecution, before/afterMCPExecution, beforeReadFile, afterFileEdit, subagentStart, subagentStop and stop. User entries are preserved.
- `~/.cursor/mcp.json` with `mcpServers.agentcity` (stdio, `agentcity-mcp`).

Permission events go through `/hooks/pre-tool`; a `deny` is answered with `{ "permission": "deny", ... }`. With the engine down or on any error it answers `{ "permission": "allow" }` (or `{ "continue": true }` for beforeSubmitPrompt), always valid JSON. It never sends file contents or tool output; prompts are truncated to 120 characters and redacted. Backup in `~/.agentcity/backups/cursor/`; uninstalling restores byte for byte.

## OpenAI / Anthropic proxy

Package `@agentcity/proxy`: local proxy on `127.0.0.1:4318` compatible with `/v1/chat/completions` and `/v1/responses` (OpenAI) and `/v1/messages` (Anthropic), with pass-through SSE streaming.

```bash
agentcity-proxy --port 4318
OPENAI_BASE_URL=http://127.0.0.1:4318/v1
ANTHROPIC_BASE_URL=http://127.0.0.1:4318
```

Upstreams can be set with `AGENTCITY_OPENAI_UPSTREAM` / `AGENTCITY_ANTHROPIC_UPSTREAM`. The optional `x-agentcity-session` header groups calls into a session (it is not forwarded). It emits `step.start`/`step.end` with `action: 'llm.call'`, model, duration and estimated cost, plus one `step.end` per tool call in the response. Headers and bodies are never logged. If the engine does not answer, events are dropped and the proxy keeps working.

## SDK for custom agents

Package `@agentcity/sdk`.

```ts
import { createAgentCity } from '@agentcity/sdk';

const ac = createAgentCity({ tool: 'my-agent', project: 'demo' });
ac.sessionStart();
await ac.step('Bash', { target: 'pnpm test', category: 'test' }, () => runTests());
if ((await ac.requestApproval({ action: 'Bash', target: 'git push --force' })) === 'allow') {
  // ...
}
await ac.sessionEnd();
```

It also offers `plan`, `handoff`, `metric`, `lesson.recall`, `lesson.write`, `emit` and `flush`. If the engine is unreachable, `requestApproval` returns `allow` by default (`failOpen`). `toOtelSpans` and `exportOtlp` export events as OpenTelemetry (OTLP) traces.

## MCP

`@agentcity/mcp-server` (stdio) works with any MCP client. Tools: `consultar_memoria`, `recordar`, `pedir_aprobacion`, `reportar_paso`, `reportar_plan`. See [Verified memory](./memory).

```bash
claude mcp add agentcity -e AGENTCITY_SOURCE=claude-code -- npx -y @agentcity/mcp-server
```

For Cursor, ChatGPT or other clients that launch stdio servers, use `npx -y @agentcity/mcp-server` (or `agentcity-mcp`) and set `AGENTCITY_SOURCE` to the client name. If the client only accepts remote (HTTP) MCP, a local stdio→HTTP bridge is needed for now.

## In development

- **Codex**: adapter in development.
- **Gemini CLI**: adapter in development.

Meanwhile they can connect through the MCP server or the proxy.
