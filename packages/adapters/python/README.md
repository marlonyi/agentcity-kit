# agentcity (Python)

AgentCity client for Python agents. Requires Python 3.9+ and has **no required dependencies** (it uses the stdlib `urllib`).
Everything stays local: it talks only to the engine at `http://127.0.0.1:4317` (`AGENTCITY_PORT`), with proxies bypassed.

```bash
pip install agentcity              # core
pip install "agentcity[langgraph]" # + langchain-core
pip install "agentcity[crewai]"    # + crewai
```

## Core client

```python
from agentcity import AgentCity

ac = AgentCity("my-agent", project="shop", fail_open=True)
ac.session_start()
with ac.step("bash", target="pytest -q"):
    run_tests()
if ac.request_approval("delete_file", target="db.sqlite") == "deny":
    ...
ac.session_end()  # flushes
```

- Events are batched (`flush_interval=0.2`, `max_batch=50`) and posted to `POST /events`.
- `request_approval` / `pre_tool` probe `/health` with `connect_timeout` (0.3 s) and then wait for the human decision.
  If the engine is unreachable, it returns `allow` when `fail_open=True` (default) and `deny` otherwise.
- Network errors never raise. Secrets are removed with `redact_secrets`, which uses the same patterns as
  `packages/spec/src/secrets.ts`. A contract test checks that both filters give identical results.

## LangGraph / LangChain (Python)

```python
from agentcity.langgraph import AgentCityCallbackHandler

handler = AgentCityCallbackHandler(nodes=["agent", "tools"], require_approval_for=lambda tool, args: tool == "bash")
graph.invoke(inputs, config={"callbacks": [handler]})
```

This maps graph nodes to `plan.update` and `step.*`, node transitions to `handoff`, and tools and LLM calls (model,
tokens, estimated cost) to `step.*` and `metric`. `raise_error = True`, so a denied tool raises `ApprovalDenied` and
does not run. Docs: https://python.langchain.com/docs/concepts/callbacks/ ,
https://reference.langchain.com/python/langchain-core/callbacks/base/BaseCallbackHandler ,
https://langchain-ai.github.io/langgraph/concepts/streaming/

## CrewAI

```python
from agentcity import AgentCity
from agentcity.crewai import create_listener, install_approval_hook

ac = AgentCity("crewai")
listener = create_listener(ac)          # keep a reference
install_approval_hook(ac, lambda tool, args: tool in ("delete_database",))
crew.kickoff()
```

The listener translates crew, agent, task, tool and LLM start/end/error events: tasks become `PlanNode`s and agent
changes become `handoff`s. The approval hook is a `before_tool_call` hook that returns `False` (CrewAI blocks the tool)
when the call is denied. Docs: https://docs.crewai.com/en/concepts/event-listener and https://docs.crewai.com/en/learn/tool-hooks

`crewai` and `langchain_core` are imported lazily, so neither is needed unless you use them.

## Development

`pnpm --filter @agent-city/python test` runs `python -m pytest`, or `unittest` when pytest is not installed. The tests
run against a fake engine built on `http.server`. `build` and `typecheck` compile every module. All three tasks exit 0
with a message when Python is not installed.
