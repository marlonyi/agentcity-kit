import os
import sys
import types
import unittest
import uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src"))

from agentcity import AgentCity  # noqa: E402
from agentcity.crewai import EVENT_NAMES, CrewAIBridge, approval_hook  # noqa: E402
from agentcity.langgraph import AgentCityCallbackHandler, ApprovalDenied, estimate_cost  # noqa: E402
from fake_engine import FakeEngine  # noqa: E402


class LangGraphTest(unittest.TestCase):
    def setUp(self):
        self.eng = FakeEngine()

    def tearDown(self):
        self.eng.close()

    def test_graph_run(self):
        h = AgentCityCallbackHandler(url=self.eng.url, nodes=["agent", "tools"])
        root, n1, llm, n2, t1, inner = (uuid.uuid4() for _ in range(6))
        h.on_chain_start({}, {}, run_id=root, name="LangGraph")
        h.on_chain_start({}, {}, run_id=n1, parent_run_id=root, metadata={"langgraph_node": "agent"}, name="agent")
        h.on_chain_start({}, {}, run_id=inner, parent_run_id=n1, metadata={"langgraph_node": "agent"}, name="RunnableSequence")
        h.on_chain_end({}, run_id=inner)
        h.on_llm_start({"kwargs": {"model_name": "claude-sonnet-4-5"}}, ["hi"], run_id=llm, parent_run_id=n1)
        h.on_llm_end({"llm_output": {"token_usage": {"prompt_tokens": 1000, "completion_tokens": 100}}}, run_id=llm)
        h.on_chain_end({}, run_id=n1)
        h.on_chain_start({}, {}, run_id=n2, parent_run_id=root, metadata={"langgraph_node": "tools"}, name="tools")
        h.on_tool_start({"name": "read_file"}, "a.txt", run_id=t1)
        h.on_tool_end(types.SimpleNamespace(content="contents"), run_id=t1)
        h.on_chain_end({}, run_id=n2)
        h.on_chain_end({}, run_id=root)
        ev = self.eng.events
        kinds = [e["kind"] for e in ev]
        self.assertEqual(kinds[0], "session.start")
        self.assertEqual(kinds[-1], "session.end")
        self.assertEqual(kinds.count("handoff"), 1)
        llm_end = next(e for e in ev if e["kind"] == "step.end" and e["step"]["action"] == "llm")
        self.assertAlmostEqual(llm_end["step"]["costUsd"], (1000 * 3 + 100 * 15) / 1e6)
        self.assertEqual(llm_end["step"]["tokens"], {"input": 1000, "output": 100})
        plans = [e for e in ev if e["kind"] == "plan.update"]
        self.assertEqual([n["state"] for n in plans[-1]["plan"]["nodes"]], ["done", "done"])
        self.assertEqual(sum(1 for e in ev if e["kind"] == "step.start" and e["step"]["action"].startswith("node:")), 2)

    def test_denied_tool_raises(self):
        self.eng.decision = "deny"
        h = AgentCityCallbackHandler(url=self.eng.url, require_approval_for=lambda name, inp: inp.get("command", "").startswith("rm"))
        self.assertTrue(h.raise_error)
        with self.assertRaises(ApprovalDenied):
            h.on_tool_start({"name": "bash"}, '{"command": "rm -rf /"}', run_id=uuid.uuid4())
        h.on_tool_start({"name": "bash"}, '{"command": "ls"}', run_id=uuid.uuid4())
        h.client.flush()
        self.assertEqual(len(self.eng.pre_tool), 1)
        self.assertIs(self.eng.pre_tool[0]["requireHuman"], True)
        self.assertNotIn("requireHuman", str(self.eng.events))
        self.assertTrue(any(e["step"].get("status") == "blocked" for e in self.eng.events if "step" in e))

    def test_cost(self):
        self.assertIsNone(estimate_cost("mystery", 1, 1))
        self.assertEqual(estimate_cost("gpt-4o-mini-2024", 1_000_000, 0), 0.15)


class CrewAITest(unittest.TestCase):
    def setUp(self):
        self.eng = FakeEngine()

    def tearDown(self):
        self.eng.close()

    def test_register_and_translate(self):
        handlers = {}

        class Bus:
            def on(self, cls):
                def deco(fn):
                    handlers[cls.__name__] = fn
                    return fn
                return deco

        mod = types.SimpleNamespace(**{n: type(n, (), {}) for n in EVENT_NAMES if not n.startswith("LLM")})
        b = CrewAIBridge(url=self.eng.url)
        b.register(Bus(), mod)
        self.assertEqual(len(handlers), len(EVENT_NAMES) - 3)
        ns = types.SimpleNamespace
        a1, a2, task = ns(role="Researcher"), ns(role="Writer"), ns(id="t1", description="Find facts")
        handlers["CrewKickoffStartedEvent"](None, ns(crew_name="demo"))
        handlers["TaskStartedEvent"](None, ns(task=task, agent=a1))
        handlers["AgentExecutionStartedEvent"](None, ns(agent=a1, task=task))
        handlers["ToolUsageStartedEvent"](None, ns(tool_name="search_web", tool_args={"q": "x"}))
        handlers["ToolUsageErrorEvent"](None, ns(tool_name="search_web", error="timeout"))
        handlers["AgentExecutionCompletedEvent"](None, ns(agent=a1, output="ok"))
        handlers["AgentExecutionStartedEvent"](None, ns(agent=a2, task=task))
        handlers["AgentExecutionCompletedEvent"](None, ns(agent=a2, output="ok"))
        handlers["TaskCompletedEvent"](None, ns(task=task, agent=a2, output="ok"))
        handlers["CrewKickoffCompletedEvent"](None, ns(crew_name="demo", output="final"))
        handlers["TaskStartedEvent"](None, object())  # malformed event never raises
        kinds = [e["kind"] for e in self.eng.events]
        self.assertEqual(kinds[0], "session.start")
        self.assertIn("handoff", kinds)
        tool_end = next(e for e in self.eng.events if e["kind"] == "step.end" and e["step"]["action"] == "search_web")
        self.assertEqual((tool_end["step"]["status"], tool_end["step"]["category"]), ("error", "search"))

    def test_approval_hook(self):
        c = AgentCity("crewai", url=self.eng.url)
        hook = approval_hook(c, lambda name, inp: name == "delete_db")
        ctx = types.SimpleNamespace
        self.assertIsNone(hook(ctx(tool_name="search", tool_input={})))
        self.assertIsNone(hook(ctx(tool_name="delete_db", tool_input={})))
        self.eng.decision = "deny"
        self.assertIs(hook(ctx(tool_name="delete_db", tool_input={})), False)
        self.assertEqual(len(self.eng.pre_tool), 2)
        self.assertTrue(all(r["requireHuman"] is True for r in self.eng.pre_tool))
        self.eng.cut = True
        self.assertIs(hook(ctx(tool_name="delete_db", tool_input={})), False)


if __name__ == "__main__":
    unittest.main()
