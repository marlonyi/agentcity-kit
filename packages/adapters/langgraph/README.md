# @agent-city/langgraph

Callback handler for LangChain.js / LangGraph.js that sends graph runs to the local AgentCity engine
(127.0.0.1:4317) using `@agent-city/sdk`.

| LangChain callback | AgentCity event |
| --- | --- |
| outermost chain start/end | `session.start` / `session.end` |
| graph node start/end (`metadata.langgraph_node === runName`) | `step.start`/`step.end` (`node:<name>`), `plan.update` (one `PlanNode` per node: pending → active → done/failed) |
| moving from node A to node B | `handoff` (`toAgentId: B`) |
| `handleToolStart/End/Error` | `step.start`/`step.end`, category via `categorize()` |
| `handleLLMStart`/`handleChatModelStart`/`handleLLMEnd` | `step.*` with `model`, `tokens`, `costUsd` (estimate) + `metric` events |
| errors | `step.end` with `status: error` (or `blocked` if denied) |

```ts
import { createLangGraphHandler } from '@agent-city/langgraph';

const agentcity = createLangGraphHandler({
  nodes: ['agent', 'tools'],
  requireApprovalFor: (tool, input) => tool === 'bash' || tool.startsWith('delete'),
});
await graph.invoke(input, { callbacks: [agentcity] });
```

**Control:** when `requireApprovalFor` returns true, the handler calls `requestApproval` (engine `/hooks/pre-tool`) and
waits. If denied it throws `AgentCityApprovalDeniedError`; the handler sets `raiseError = true` and `awaitHandlers = true`
so LangChain waits for the decision and propagates the error, so the tool does not run. If the engine is down, the
`failOpen` option decides (default: allow).

`@langchain/core` is an optional peer dependency: the handler is duck-typed (it has `name`, so LangChain uses it as is).
Costs use `DEFAULT_PRICING` (approximate USD per 1M tokens, matched by model prefix); override them with `pricing`.

Official docs consulted:
- https://js.langchain.com/docs/concepts/callbacks/
- https://v03.api.js.langchain.com/classes/_langchain_core.callbacks_base.BaseCallbackHandler.html
- https://langchain-ai.github.io/langgraphjs/how-tos/streaming/ (node metadata `langgraph_node`, `langgraph_step`)

Tests: `pnpm --filter @agent-city/langgraph test`. These use mocked objects and no network, plus a contract test that
runs the Python emitter (`../python/tests/emit_fixture.py`) and validates its events with `parseEvent`. The contract
test is skipped when Python is missing.
