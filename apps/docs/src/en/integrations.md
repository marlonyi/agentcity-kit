# Integrations

Every integration emits [Agent Activity Protocol](./specification) events to the local engine. None is first or second class.

## Claude Code

Package `@agent-city/adapter-claude-code`. `agentcity init` installs it into `~/.claude/settings.json` with an idempotent merge (our entries are identified by `agentcity-hook` in the command).

- `agentcity-hook PreToolUse` calls `POST /hooks/pre-tool` and answers with `hookSpecificOutput.permissionDecision` (`allow` or `deny`): a policy really blocks.
- If the engine does not accept the connection within 40 ms, the hook exits 0 silently and Claude Code follows its normal permission flow.
- Other events go to `POST /events`, fire-and-forget. Always exit 0, never stderr.

Mapping: PreToolUse → `step.start`; PostToolUse → `step.end` (+ `plan.update` for TodoWrite); SessionStart → `session.start`; SessionEnd → `session.end`; Stop → `metric`; SubagentStop → `handoff`; UserPromptSubmit / Notification → `step.end` (communicate).

## Cursor

Package `@agent-city/adapter-cursor`. It installs:

- `~/.cursor/hooks.json` (`version: 1`) with `agentcity-cursor-hook <event>` for sessionStart, sessionEnd, beforeSubmitPrompt, before/afterShellExecution, before/afterMCPExecution, beforeReadFile, afterFileEdit, subagentStart, subagentStop and stop. User entries are preserved.
- `~/.cursor/mcp.json` with `mcpServers.agentcity` (stdio, `agentcity-mcp`).

Permission events go through `/hooks/pre-tool`; a `deny` is answered with `{ "permission": "deny", ... }`. With the engine down or on any error it answers `{ "permission": "allow" }` (or `{ "continue": true }` for beforeSubmitPrompt), always valid JSON. It never sends file contents or tool output; prompts are truncated to 120 characters and redacted. Backup in `~/.agentcity/backups/cursor/`; uninstalling restores byte for byte.

## OpenAI / Anthropic proxy

Package `@agent-city/proxy`: local proxy on `127.0.0.1:4318` compatible with `/v1/chat/completions` and `/v1/responses` (OpenAI) and `/v1/messages` (Anthropic), with pass-through SSE streaming.

```bash
agentcity-proxy --port 4318
OPENAI_BASE_URL=http://127.0.0.1:4318/v1
ANTHROPIC_BASE_URL=http://127.0.0.1:4318
```

Upstreams can be set with `AGENTCITY_OPENAI_UPSTREAM` / `AGENTCITY_ANTHROPIC_UPSTREAM`. The optional `x-agentcity-session` header groups calls into a session (it is not forwarded). It emits `step.start`/`step.end` with `action: 'llm.call'`, model, duration and estimated cost, plus one `step.end` per tool call in the response. Headers and bodies are never logged. If the engine does not answer, events are dropped and the proxy keeps working.

## SDK for custom agents

Package `@agent-city/sdk`.

```ts
import { createAgentCity } from '@agent-city/sdk';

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

`@agent-city/mcp-server` (stdio) works with any MCP client. Tools: `consultar_memoria`, `recordar`, `pedir_aprobacion`, `reportar_paso`, `reportar_plan`. See [Verified memory](./memory).

```bash
claude mcp add agentcity -e AGENTCITY_SOURCE=claude-code -- npx -y @agent-city/mcp-server
```

For Cursor, ChatGPT or other clients that launch stdio servers, use `npx -y @agent-city/mcp-server` (or `agentcity-mcp`) and set `AGENTCITY_SOURCE` to the client name. If the client only accepts remote (HTTP) MCP, a local stdio→HTTP bridge is needed for now.

## In development

- **Codex**: adapter in development.
- **Gemini CLI**: adapter in development.

Meanwhile they can connect through the MCP server or the proxy.

## Approve from Slack (Socket Mode)

Off by default. Each pending approval is posted to a channel with **Allow** and **Deny** buttons. It uses **Socket
Mode**: the engine opens an **outbound** connection to Slack, so your PC needs no public URL or tunnel.

1. At <https://api.slack.com/apps> create an app ("From scratch") in your workspace.
2. **Socket Mode** → enable it and create an *app-level token* with the `connections:write` scope (starts with `xapp-`).
3. **Interactivity & Shortcuts** → enable it (no URL needed with Socket Mode).
4. **OAuth & Permissions** → add the bot scope `chat:write`, install the app and copy the *Bot User OAuth Token* (`xoxb-`).
5. Invite the bot to the channel (`/invite @your-app`) and copy the channel **id** (channel details → bottom of *About*).
6. On your PC:

```bash
agentcity slack setup --channel C0123456789 --approver U0AAAAAAA --approver U0BBBBBBB
export AGENTCITY_SLACK_APP_TOKEN=xapp-…   # PowerShell: $env:AGENTCITY_SLACK_APP_TOKEN="xapp-…"
export AGENTCITY_SLACK_BOT_TOKEN=xoxb-…
agentcity start                           # "Slack approvals ON…"
agentcity slack status                    # live / error
```

- **Only approvers decide** (`--approver`, member id `U…`): being in the channel is not enough. Clicks from anyone else
  are ignored. The decision is audited as `by: slack:<id>`.
- **Tokens live only in the environment**: never written to `config.json`, never in logs or responses.
- Slack only receives the tool, project, action and target **redacted and clipped** (300 characters); the text is
  escaped so it can never mention anyone or create links.
- The message is updated with the outcome whoever decides (Slack, the PC, the phone or the timeout).
- `agentcity slack off` turns it off. It is independent from the *incoming webhook* notice in `agentcity integrations`.
