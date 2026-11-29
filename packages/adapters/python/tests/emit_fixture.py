"""Emits events from every integration as JSON on stdout (consumed by the TS contract test in packages/adapters/langgraph)."""
import json
import os
import sys
import types
import uuid

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "src"))

from agentcity import redact_secrets  # noqa: E402
from agentcity.crewai import CrewAIBridge  # noqa: E402
from agentcity.langgraph import AgentCityCallbackHandler  # noqa: E402


def collect():
    out = []

    def transport(method, path, body, timeout):
        if path == "/events":
            out.extend(json.loads(body))
            return {"accepted": 1}
        if path == "/health":
            return {"ok": True}
        if path == "/hooks/pre-tool":
            return {"decision": "allow"}
        return {}

    return out, transport


def run_langgraph(transport):
    h = AgentCityCallbackHandler(tool="langgraph-py", transport=transport, nodes=["agent", "tools"], require_approval_for=lambda n, i: n == "bash")
    root, n1, llm, n2, t1 = (uuid.uuid4() for _ in range(5))
    h.on_chain_start({"id": ["langgraph", "Pregel"]}, {}, run_id=root, name="LangGraph")
    h.on_chain_start({}, {}, run_id=n1, parent_run_id=root, metadata={"langgraph_node": "agent"}, name="agent")
    h.on_chat_model_start({"kwargs": {"model": "gpt-4o-mini"}}, [[]], run_id=llm, parent_run_id=n1, metadata={"langgraph_node": "agent"})
    h.on_llm_end({"llm_output": {"token_usage": {"prompt_tokens": 100, "completion_tokens": 20}}}, run_id=llm)
    h.on_chain_end({}, run_id=n1)
    h.on_chain_start({}, {}, run_id=n2, parent_run_id=root, metadata={"langgraph_node": "tools"}, name="tools")
    h.on_tool_start({"name": "bash"}, '{"command": "echo sk-ant-abcdefghijklmnop"}', run_id=t1, parent_run_id=n2)
    h.on_tool_error(RuntimeError("exit 1"), run_id=t1)
    h.on_chain_error(RuntimeError("exit 1"), run_id=n2)
    h.on_chain_end({}, run_id=root)


def run_crewai(transport):
    b = CrewAIBridge(tool="crewai", transport=transport)
    ns = types.SimpleNamespace
    agent = ns(role="Senior Researcher")
    task = ns(id="t1", name="research", description="Research the topic")
    for name, ev in [
        ("CrewKickoffStartedEvent", ns(crew_name="demo")),
        ("TaskStartedEvent", ns(task=task, agent=agent)),
        ("AgentExecutionStartedEvent", ns(agent=agent, task=task)),
        ("LLMCallStartedEvent", ns(model="gpt-4o")),
        ("LLMCallCompletedEvent", ns(model="gpt-4o")),
        ("ToolUsageStartedEvent", ns(tool_name="search_web", tool_args={"q": "x"}, agent_role="Senior Researcher")),
        ("ToolUsageFinishedEvent", ns(tool_name="search_web", output="ok")),
        ("AgentExecutionCompletedEvent", ns(agent=agent, output="done")),
        ("AgentExecutionStartedEvent", ns(agent=ns(role="Writer"), task=task)),
        ("AgentExecutionErrorEvent", ns(agent=ns(role="Writer"), error="oops")),
        ("TaskCompletedEvent", ns(task=task, agent=agent, output="report")),
        ("CrewKickoffCompletedEvent", ns(crew_name="demo", output="final")),
    ]:
        b.handle(name, None, ev)


SECRET_SAMPLES = [
    "key sk-ant-api03-abcdefghijklmnopqrstuvwxyz",
    "OPENAI sk-proj-abcdefghijklmnopqrstuvwxyz0123",
    "ghp_abcdefghijklmnopqrstuvwxyz0123 and github_pat_abcdefghijklmnopqrstuvwx_yz",
    "AKIAABCDEFGHIJKLMNOP AIzaSyA-abcdefghijklmnopqrstuvwxyz012345 xoxb-1234567890-abc",
    "jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop",
    "-----BEGIN RSA PRIVATE KEY-----\nMIIEow\n-----END RSA PRIVATE KEY-----",
    "Authorization: Bearer abc.def.ghijklmnop and basic dXNlcjpwYXNzd29yZA==",
    "postgres://user:hunter2@db:5432/x https://a:b@c.com",
    "API_KEY=abc123 db_password: 'xyz' GITHUB_TOKEN=\"t0k\" credentials=foo",
    "cli --password hunter2 --token=abc --api-key xyz",
    "nothing secret here, just text",
]

if __name__ == "__main__":
    events, transport = collect()
    run_langgraph(transport)
    run_crewai(transport)
    sys.stdout.write(json.dumps({"events": events, "secrets": [[s, redact_secrets(s)] for s in SECRET_SAMPLES]}))
