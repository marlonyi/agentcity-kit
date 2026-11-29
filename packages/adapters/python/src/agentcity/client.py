"""AgentCity engine client (stdlib only). Never raises on network errors."""
import json
import threading
import time
import urllib.parse
import urllib.request
from contextlib import contextmanager
from typing import Any, Callable, Dict, Iterator, List, Optional

from .events import categorize, create_event, engine_url, new_id

APPROVAL_TIMEOUT_S = 5 * 60
# Bypass any HTTP(S)_PROXY env: the engine is local only (127.0.0.1) and nothing should leave the PC.
_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


class AgentCity:
    """Buffers events and posts them in batches to POST /events; approvals go to POST /hooks/pre-tool."""

    def __init__(
        self,
        tool: str,
        *,
        tool_version: Optional[str] = None,
        session_id: Optional[str] = None,
        agent_id: str = "main",
        role: Optional[str] = None,
        model: Optional[str] = None,
        project: Optional[str] = None,
        cwd: Optional[str] = None,
        url: Optional[str] = None,
        flush_interval: float = 0.2,
        max_batch: int = 50,
        request_timeout: float = 1.0,
        connect_timeout: float = 0.3,
        fail_open: bool = True,
        transport: Optional[Callable[[str, str, Optional[bytes], float], Optional[Any]]] = None,
    ) -> None:
        self.tool, self.tool_version = tool, tool_version
        self.session_id = session_id or new_id()
        self.agent_id, self.role, self.model = agent_id, role, model
        self.project, self.cwd = project, cwd
        self.base = (url or engine_url()).rstrip("/")
        self.flush_interval, self.max_batch = flush_interval, max_batch
        self.request_timeout, self.connect_timeout = request_timeout, connect_timeout
        self.fail_open = fail_open
        self._transport = transport or self._http
        self._queue: List[Dict[str, Any]] = []
        self._lock = threading.Lock()
        self._send_lock = threading.Lock()
        self._timer: Optional[threading.Timer] = None

    # ---- transport ----
    def _http(self, method: str, path: str, body: Optional[bytes], timeout: float) -> Optional[Any]:
        req = urllib.request.Request(self.base + path, data=body, method=method, headers={"content-type": "application/json"})
        with _opener.open(req, timeout=timeout) as res:  # noqa: S310 (local engine URL)
            raw = res.read()
            return json.loads(raw) if raw else {}

    def _request(self, method: str, path: str, payload: Any = None, timeout: Optional[float] = None) -> Optional[Any]:
        try:
            body = json.dumps(payload).encode("utf-8") if payload is not None else None
            return self._transport(method, path, body, timeout if timeout is not None else self.request_timeout)
        except Exception:  # never break the user's agent
            return None

    # ---- events ----
    def build(self, kind: str, *, agent_id: Optional[str] = None, **extra: Any) -> Dict[str, Any]:
        source = {"tool": self.tool, **({"version": self.tool_version} if self.tool_version else {})}
        session = {"id": self.session_id, **({"project": self.project} if self.project else {}), **({"cwd": self.cwd} if self.cwd else {})}
        agent = {"id": agent_id or self.agent_id, **({"role": self.role} if self.role else {}), **({"model": self.model} if self.model else {})}
        return create_event(kind, source, session, agent, **extra)

    def emit(self, kind: str, **extra: Any) -> Dict[str, Any]:
        ev = self.build(kind, **extra)
        with self._lock:
            self._queue.append(ev)
            full = len(self._queue) >= self.max_batch
            if not full and self._timer is None:
                self._timer = threading.Timer(self.flush_interval, self.flush)
                self._timer.daemon = True
                self._timer.start()
        if full:
            self.flush()
        return ev

    def flush(self) -> None:
        with self._lock:
            if self._timer is not None:
                self._timer.cancel()
                self._timer = None
            batch, self._queue = self._queue, []
        if batch:
            with self._send_lock:
                self._request("POST", "/events", batch)

    def pending(self) -> int:
        return len(self._queue)

    # ---- high level ----
    def session_start(self) -> None:
        self.emit("session.start")

    def session_end(self) -> None:
        self.emit("session.end")
        self.flush()

    def step_start(self, action: str, *, target: Optional[str] = None, category: Optional[str] = None, **step_extra: Any) -> Dict[str, Any]:
        step = {"id": new_id(), "action": action, "category": category or categorize(action), **({"target": target} if target else {}), **step_extra}
        self.emit("step.start", step=step)
        return {**step, "_t0": time.perf_counter()}

    def step_end(self, started: Dict[str, Any], status: str = "ok", summary: Optional[str] = None, **step_extra: Any) -> None:
        step = {k: v for k, v in started.items() if k != "_t0"}
        step.update(status=status, durationMs=max(0, round((time.perf_counter() - started.get("_t0", time.perf_counter())) * 1000)), **step_extra)
        if summary:
            step["summary"] = summary
        self.emit("step.end", step=step)

    @contextmanager
    def step(self, action: str, *, target: Optional[str] = None, category: Optional[str] = None, summary: Optional[str] = None) -> Iterator[Dict[str, Any]]:
        s = self.step_start(action, target=target, category=category)
        try:
            yield s
        except BaseException as err:
            self.step_end(s, "error", str(err) or type(err).__name__)
            raise
        self.step_end(s, "ok", summary)

    def request_approval(self, action: str, *, target: Optional[str] = None, category: Optional[str] = None, reason: Optional[str] = None) -> str:
        """Blocks until a human/policy decides. Returns 'allow' or 'deny'; fail_open applies only if the engine is down; a failure mid-request is 'deny'."""
        fallback = "allow" if self.fail_open else "deny"
        step = {"action": action, "category": category or categorize(action), **({"target": target} if target else {})}
        ev = self.build("approval.request", step=step, approval={"requestId": new_id(), **({"reason": reason} if reason else {})})
        health = self._request("GET", "/health", timeout=self.connect_timeout)
        if not isinstance(health, dict) or not health.get("ok"):
            return fallback
        # The engine is up: a cut/timeout/garbage reply mid-request denies ("AgentCity no recibió decisión"); fail_open
        # only covers an unreachable engine. requireHuman (protocol 0.4): a human must decide even if a policy allows.
        res = self._request("POST", "/hooks/pre-tool", {"event": ev, "requireHuman": True}, timeout=APPROVAL_TIMEOUT_S + 5)
        decision = res.get("decision") if isinstance(res, dict) else None
        return decision if decision in ("allow", "deny") else "deny"

    pre_tool = request_approval

    def plan(self, nodes: List[Dict[str, Any]]) -> None:
        self.emit("plan.update", plan={"nodes": nodes})

    def handoff(self, to_agent_id: str, summary: Optional[str] = None) -> None:
        self.emit("handoff", handoff={"toAgentId": to_agent_id, **({"summary": summary} if summary else {})})

    def metric(self, name: str, value: float, unit: Optional[str] = None) -> None:
        self.emit("metric", metric={"name": name, "value": value, **({"unit": unit} if unit else {})})

    def recall(self, query: str, project: Optional[str] = None) -> List[Dict[str, Any]]:
        qs = {"q": query}
        if project or self.project:
            qs["project"] = project or self.project  # type: ignore[assignment]
        res = self._request("GET", "/lessons?" + urllib.parse.urlencode(qs))
        if not isinstance(res, list):
            return []
        if res:
            self.emit("lesson.recall", lesson={"id": res[0].get("id", ""), "text": res[0].get("text", ""), "score": res[0].get("score")})
        return res

    def remember(self, text: str, evidence: str, verified: bool, tags: Optional[List[str]] = None, project: Optional[str] = None) -> Dict[str, Any]:
        if verified is not True:
            return {"error": "Only verified lessons (tests passed) are stored / Solo se guardan lecciones verificadas"}
        body = {"text": text, "evidence": evidence, "verified": True, "tags": tags or [],
                "source": {"tool": self.tool, "sessionId": self.session_id, "agentId": self.agent_id}}
        if project or self.project:
            body["project"] = project or self.project
        res = self._request("POST", "/lessons", body)
        if not isinstance(res, dict):
            return {"error": "AgentCity engine unreachable"}
        if "id" in res:
            self.emit("lesson.write", lesson={"id": res["id"], "text": res.get("text", text), "evidence": res.get("evidence", evidence), "score": res.get("score")})
        return res
