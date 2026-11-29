"""LangChain / LangGraph (Python) callback handler.

Works without langchain-core installed (the base class falls back to ``object``), so it can be imported and tested
anywhere. Docs: https://python.langchain.com/docs/concepts/callbacks/ ,
https://reference.langchain.com/python/langchain-core/callbacks/base/BaseCallbackHandler ,
https://langchain-ai.github.io/langgraph/concepts/streaming/
"""
import json
from typing import Any, Callable, Dict, List, Optional
from uuid import UUID

from .client import AgentCity
from .events import categorize

try:  # lazy/optional: never require langchain-core
    from langchain_core.callbacks import BaseCallbackHandler as _Base  # type: ignore
except Exception:  # pragma: no cover - depends on environment
    _Base = object  # type: ignore[misc,assignment]

DEFAULT_PRICING: Dict[str, Dict[str, float]] = {
    "gpt-4o-mini": {"input": 0.15, "output": 0.6},
    "gpt-4o": {"input": 2.5, "output": 10},
    "gpt-4.1-mini": {"input": 0.4, "output": 1.6},
    "gpt-4.1": {"input": 2, "output": 8},
    "claude-3-5-haiku": {"input": 0.8, "output": 4},
    "claude-haiku": {"input": 1, "output": 5},
    "claude-3-5-sonnet": {"input": 3, "output": 15},
    "claude-sonnet": {"input": 3, "output": 15},
    "claude-opus": {"input": 15, "output": 75},
    "gemini-1.5-flash": {"input": 0.075, "output": 0.3},
    "gemini-2.0-flash": {"input": 0.1, "output": 0.4},
}


class ApprovalDenied(Exception):
    """Raised from on_tool_start when AgentCity denies the tool (raise_error=True makes LangChain propagate it)."""

    def __init__(self, tool_name: str) -> None:
        super().__init__(f'AgentCity: tool "{tool_name}" was denied')
        self.tool_name = tool_name


def estimate_cost(model: Optional[str], tokens_in: int, tokens_out: int, pricing: Optional[Dict[str, Dict[str, float]]] = None) -> Optional[float]:
    if not model:
        return None
    m = model.lower()
    table = pricing or DEFAULT_PRICING
    keys = sorted((k for k in table if k.lower() in m), key=len, reverse=True)
    if not keys:
        return None
    p = table[keys[0]]
    return (tokens_in * p["input"] + tokens_out * p["output"]) / 1_000_000


def _short(v: Any, n: int = 160) -> Optional[str]:
    if v is None:
        return None
    if not isinstance(v, str):
        try:
            v = json.dumps(v, default=str)
        except Exception:
            v = str(v)
    return v if len(v) <= n else v[: n - 1] + "…"


def _name(serialized: Optional[Dict[str, Any]], kwargs: Dict[str, Any], default: str) -> str:
    if kwargs.get("name"):
        return str(kwargs["name"])
    s = serialized or {}
    if s.get("name"):
        return str(s["name"])
    ids = s.get("id") or []
    return str(ids[-1]) if ids else default


def _usage(response: Any) -> Optional[Dict[str, int]]:
    lo = getattr(response, "llm_output", None) or (response.get("llm_output") if isinstance(response, dict) else None) or {}
    tu = lo.get("token_usage") or lo.get("usage") or {}
    i = int(tu.get("prompt_tokens") or tu.get("input_tokens") or 0)
    o = int(tu.get("completion_tokens") or tu.get("output_tokens") or 0)
    if i or o:
        return {"input": i, "output": o}
    gens = getattr(response, "generations", None) or (response.get("generations") if isinstance(response, dict) else None) or []
    for g in gens:
        for c in g or []:
            msg = getattr(c, "message", None) if not isinstance(c, dict) else c.get("message")
            um = getattr(msg, "usage_metadata", None) if not isinstance(msg, dict) else (msg or {}).get("usage_metadata")
            if um:
                i += int(um.get("input_tokens", 0))
                o += int(um.get("output_tokens", 0))
    return {"input": i, "output": o} if (i or o) else None


class AgentCityCallbackHandler(_Base):  # type: ignore[misc,valid-type]
    """Translates graph nodes, tools, LLM calls and errors into AgentCity events."""

    raise_error = True  # a denied approval must really stop the tool
    run_inline = True

    def __init__(
        self,
        client: Optional[AgentCity] = None,
        *,
        nodes: Optional[List[str]] = None,
        require_approval_for: Optional[Callable[[str, Any], bool]] = None,
        handoffs: bool = True,
        manage_session: bool = True,
        pricing: Optional[Dict[str, Dict[str, float]]] = None,
        **client_opts: Any,
    ) -> None:
        if _Base is not object:
            super().__init__()
        self.client = client or AgentCity(client_opts.pop("tool", "langgraph"), **client_opts)
        self.require_approval_for = require_approval_for
        self.handoffs, self.manage_session, self.pricing = handoffs, manage_session, pricing
        self._plan: Dict[str, Dict[str, Any]] = {n: {"id": n, "label": n, "state": "pending"} for n in nodes or []}
        self._runs: Dict[str, Dict[str, Any]] = {}
        self._root: Optional[str] = None
        self._last_node: Optional[str] = None

    # helpers
    def _set_node(self, node: str, state: str) -> None:
        self._plan[node] = {**self._plan.get(node, {"id": node, "label": node}), "state": state}
        self.client.plan(list(self._plan.values()))

    def _start(self, run_id: Any, action: str, category: str, target: Optional[str] = None, node: Optional[str] = None, model: Optional[str] = None) -> None:
        extra = {"model": model} if model else {}
        s = self.client.step_start(action, target=target, category=category, **extra)
        self._runs[str(run_id)] = {"step": s, "node": node, "model": model}

    def _end(self, run_id: Any, status: str, summary: Optional[str] = None, **extra: Any) -> Optional[Dict[str, Any]]:
        r = self._runs.pop(str(run_id), None)
        if r:
            self.client.step_end(r["step"], status, _short(summary, 200), **extra)
        return r

    # chains / graph nodes
    def on_chain_start(self, serialized: Optional[Dict[str, Any]], inputs: Any, *, run_id: UUID, parent_run_id: Optional[UUID] = None,
                       tags: Optional[List[str]] = None, metadata: Optional[Dict[str, Any]] = None, **kwargs: Any) -> None:
        name = _name(serialized, kwargs, "chain")
        node = (metadata or {}).get("langgraph_node")
        if parent_run_id is None and self._root is None:
            self._root = str(run_id)
            if self.manage_session:
                self.client.session_start()
            if self._plan:
                self.client.plan(list(self._plan.values()))
            return
        if isinstance(node, str) and node == name and not node.startswith("__"):
            if self.handoffs and self._last_node and self._last_node != node:
                self.client.handoff(node, f"{self._last_node} -> {node}")
            self._last_node = node
            self._set_node(node, "active")
            self._start(run_id, f"node:{node}", "plan", target=node, node=node)

    def on_chain_end(self, outputs: Any, *, run_id: UUID, **kwargs: Any) -> None:
        if str(run_id) == self._root:
            return self._finish_root()
        r = self._end(run_id, "ok")
        if r and r["node"]:
            self._set_node(r["node"], "done")

    def on_chain_error(self, error: BaseException, *, run_id: UUID, **kwargs: Any) -> None:
        if str(run_id) == self._root:
            return self._finish_root()
        r = self._end(run_id, "blocked" if isinstance(error, ApprovalDenied) else "error", str(error))
        if r and r["node"]:
            self._set_node(r["node"], "failed")

    def _finish_root(self) -> None:
        self._root, self._last_node = None, None
        if self.manage_session:
            self.client.session_end()
        else:
            self.client.flush()

    # tools
    def on_tool_start(self, serialized: Optional[Dict[str, Any]], input_str: str, *, run_id: UUID, parent_run_id: Optional[UUID] = None,
                      tags: Optional[List[str]] = None, metadata: Optional[Dict[str, Any]] = None, inputs: Optional[Dict[str, Any]] = None, **kwargs: Any) -> None:
        name = _name(serialized, kwargs, "tool")
        target = _short(input_str)
        if self.require_approval_for is not None:
            parsed: Any = inputs
            if parsed is None:
                try:
                    parsed = json.loads(input_str)
                except Exception:
                    parsed = input_str
            if self.require_approval_for(name, parsed):
                if self.client.request_approval(name, target=target, reason="require_approval_for") == "deny":
                    self.client.emit("step.end", step={"action": name, "category": categorize(name), "status": "blocked",
                                                       "summary": "Denied by AgentCity", **({"target": target} if target else {})})
                    raise ApprovalDenied(name)
        self._start(run_id, name, categorize(name), target=target, node=(metadata or {}).get("langgraph_node"))

    def on_tool_end(self, output: Any, *, run_id: UUID, **kwargs: Any) -> None:
        self._end(run_id, "ok", getattr(output, "content", output))

    def on_tool_error(self, error: BaseException, *, run_id: UUID, **kwargs: Any) -> None:
        self._end(run_id, "error", str(error))

    # LLMs
    def on_llm_start(self, serialized: Optional[Dict[str, Any]], prompts: Any, *, run_id: UUID, parent_run_id: Optional[UUID] = None,
                     tags: Optional[List[str]] = None, metadata: Optional[Dict[str, Any]] = None, **kwargs: Any) -> None:
        inv = kwargs.get("invocation_params") or {}
        kw = (serialized or {}).get("kwargs") or {}
        model = (metadata or {}).get("ls_model_name") or inv.get("model") or inv.get("model_name") or kw.get("model") or kw.get("model_name")
        self._start(run_id, "llm", "other", target=model, node=(metadata or {}).get("langgraph_node"), model=model)

    def on_chat_model_start(self, serialized: Optional[Dict[str, Any]], messages: Any, **kwargs: Any) -> None:
        self.on_llm_start(serialized, messages, **kwargs)

    def on_llm_end(self, response: Any, *, run_id: UUID, **kwargs: Any) -> None:
        r = self._runs.get(str(run_id))
        model = r["model"] if r else None
        usage = _usage(response)
        cost = estimate_cost(model, usage["input"], usage["output"], self.pricing) if usage else None
        extra: Dict[str, Any] = {}
        if usage:
            extra["tokens"] = usage
        if cost is not None:
            extra["costUsd"] = cost
        self._end(run_id, "ok", **extra)
        if usage:
            self.client.metric("tokens.input", usage["input"], "tokens")
            self.client.metric("tokens.output", usage["output"], "tokens")
        if cost is not None:
            self.client.metric("cost", cost, "usd")

    def on_llm_error(self, error: BaseException, *, run_id: UUID, **kwargs: Any) -> None:
        self._end(run_id, "error", str(error))
