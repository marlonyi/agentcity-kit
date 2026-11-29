import os
import sys
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src"))

from agentcity import AgentCity, create_event, is_secret_path, new_id, redact_secrets  # noqa: E402
from fake_engine import FakeEngine, free_url  # noqa: E402


class ClientTest(unittest.TestCase):
    def setUp(self):
        self.eng = FakeEngine()

    def tearDown(self):
        self.eng.close()

    def test_batches_events(self):
        c = AgentCity("py-test", url=self.eng.url, session_id="s1")
        c.session_start()
        with c.step("bash", target="ls"):
            pass
        c.plan([{"id": "a", "label": "A", "state": "active"}])
        c.handoff("b")
        c.metric("tokens", 3, "tokens")
        self.assertGreater(c.pending(), 0)
        c.session_end()
        kinds = [e["kind"] for e in self.eng.events]
        self.assertEqual(kinds, ["session.start", "step.start", "step.end", "plan.update", "handoff", "metric", "session.end"])
        end = self.eng.events[2]["step"]
        self.assertEqual((end["status"], end["category"]), ("ok", "execute"))
        self.assertTrue(all(e["session"]["id"] == "s1" and e["v"] == "0.1" for e in self.eng.events))

    def test_timer_flush(self):
        c = AgentCity("py-test", url=self.eng.url, flush_interval=0.05)
        c.emit("metric", metric={"name": "x", "value": 1})
        deadline = time.monotonic() + 5
        while not self.eng.events and time.monotonic() < deadline:
            time.sleep(0.02)
        self.assertEqual(len(self.eng.events), 1)

    def test_step_error(self):
        c = AgentCity("py-test", url=self.eng.url)
        with self.assertRaises(ValueError):
            with c.step("edit_file"):
                raise ValueError("bad")
        c.flush()
        self.assertEqual(self.eng.events[-1]["step"]["status"], "error")

    def test_approval(self):
        c = AgentCity("py-test", url=self.eng.url)
        self.assertEqual(c.request_approval("bash", target="rm -rf /"), "allow")
        self.eng.decision = "deny"
        self.assertEqual(c.pre_tool("bash"), "deny")
        self.assertEqual(self.eng.pre_tool[0]["event"]["kind"], "approval.request")
        self.assertIs(self.eng.pre_tool[0]["requireHuman"], True)
        self.assertIs(self.eng.pre_tool[1]["requireHuman"], True)

    def test_normal_events_do_not_send_require_human(self):
        c = AgentCity("py-test", url=self.eng.url)
        with c.step("bash", target="ls"):
            pass
        c.flush()
        self.assertNotIn("requireHuman", str(self.eng.events))
        self.assertEqual(self.eng.pre_tool, [])

    def test_cut_mid_approval_denies_even_with_fail_open(self):
        self.eng.cut = True
        c = AgentCity("py-test", url=self.eng.url, fail_open=True)
        self.assertEqual(c.request_approval("bash", target="rm -rf /"), "deny")
        self.assertEqual(len(self.eng.pre_tool), 1)

    def test_lessons(self):
        c = AgentCity("py-test", url=self.eng.url)
        self.assertEqual(c.recall("pnpm")[0]["id"], "l1")
        self.assertIn("error", c.remember("x", "y", verified=False))

    def test_engine_down_never_raises_and_is_fast(self):
        url = free_url()
        for fail_open, expected in ((True, "allow"), (False, "deny")):
            c = AgentCity("py-test", url=url, fail_open=fail_open, connect_timeout=0.05, request_timeout=0.05)
            t0 = time.perf_counter()
            self.assertEqual(c.request_approval("bash"), expected)
            c.emit("session.start")
            c.flush()
            self.assertEqual(c.recall("x"), [])
            self.assertLess(time.perf_counter() - t0, 1.5)

    def test_redaction_in_events(self):
        c = AgentCity("py-test", url=self.eng.url)
        c.step_start("bash", target="export OPENAI_API_KEY=sk-abcdefghijklmnopqrstuvwxyz")
        c.flush()
        self.assertNotIn("abcdefghijklmnopqrstuvwxyz", str(self.eng.events))

    def test_summary_truncated_and_ids(self):
        ev = create_event("step.end", {"tool": "t"}, {"id": "s"}, {"id": "a"}, step={"action": "x", "category": "weird", "summary": "a" * 500})
        self.assertEqual(len(ev["step"]["summary"]), 200)
        self.assertEqual(ev["step"]["category"], "other")
        ids = [new_id() for _ in range(100)]
        self.assertEqual(ids, sorted(ids))
        self.assertEqual(len(set(ids)), 100)
        self.assertEqual(len(ids[0]), 26)


class SecretsTest(unittest.TestCase):
    def test_patterns(self):
        self.assertEqual(redact_secrets("Bearer abcdefghij"), "Bearer [REDACTED]")
        self.assertEqual(redact_secrets("postgres://u:p4ss@h/db"), "postgres://u:[REDACTED]@h/db")
        self.assertEqual(redact_secrets("--token abc"), "--token [REDACTED]")
        self.assertEqual(redact_secrets("API_KEY=abc"), "API_KEY=[REDACTED]")

    def test_paths(self):
        self.assertTrue(is_secret_path("a/.env"))
        self.assertTrue(is_secret_path("C:\\x\\.env.local"))
        self.assertFalse(is_secret_path(".env.example"))
        self.assertTrue(is_secret_path("~/.ssh/id_rsa"))
        self.assertFalse(is_secret_path("src/index.ts"))


if __name__ == "__main__":
    unittest.main()
