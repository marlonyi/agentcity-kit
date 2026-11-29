"""CrewAI integration: event listener (crew/agent/task/tool/LLM start/end) and a before-tool-call approval hook.

crewai is imported lazily, only inside create_listener()/install(). Docs:
https://docs.crewai.com/en/concepts/event-listener and https://docs.crewai.com/en/learn/tool-hooks
"""
from typing import Any, Callable, Dict, Optional

from .client import AgentCity
from .events import categorize

EVENT_NAMES = (
    "CrewKickoffStartedEvent", "CrewKickoffCompletedEvent", "CrewKickoffFailedEvent",
    "AgentExecutionStartedEvent", "AgentExecutionCompletedEvent", "AgentExecutionErrorEvent",
    "TaskStartedEvent", "TaskCompletedEvent", "TaskFailedEvent",
    "ToolUsageStartedEvent", "ToolUsageFinishedEvent", "ToolUsageErrorEvent",
    "LLMCallStartedEvent", "LLMCallCompletedEvent", "LLMCallFailedEvent",
)


def _role(event: Any) -> Optional[str]:
    agent = getattr(event, "agent", None)
    return getattr(agent, "role", None) or getattr(event, "agent_role", None)


def _task_label(event: Any) -> str:
    task = getattr(event, "task", None)
    label = getattr(task, "name", None) or getattr(task, "description", None) or getattr(event, "task_name", None) or "task"
    return str(label)[:120]


def _task_id(event: Any) -> str:
    task = getattr(event, "task", None)
    tid = getattr(task, "id", None) or getattr(event, "task_id", None)
    return str(tid) if tid else _task_label(event)


def _agent_id(role: Optional[str]) -> str:
    return (role or "agent").strip().lower().replace(" ", "-") or "agent"


class CrewAIBridge:
    """Framework-agnostic translation of CrewAI events. Register with ``bridge.register(bus, events_module)``."""

    def __init__(self, client: Optional[AgentCity] = None, **client_opts: Any) -> None:
        self.client = client or AgentCity(client_opts.pop("tool", "crewai"), **client_opts)
        self._open: Dict[str, Dict[str, Any]] = {}
        self._plan: Dict[str, Dict[str, Any]] = {}
        self._last_agent: Optional[str] = None

    def _start(self, key: str, action: str, category: str, target: Optional[str] = None, agent: Optional[str] = None) -> None:
        self._open[key] = self.client.step_start(action, target=target, category=category, **({"agentRole": agent} if agent else {}))

    def _end(self, key: str, status: str, summary: Any = None) -> None:
        s = self._open.pop(key, None)
        if s:
            text = None if summary is None else str(summary)
            self.client.step_end(s, status, text[:200] if text else None)

    def _node(self, tid: str, label: str, state: str, agent: Optional[str]) -> None:
        self._plan[tid] = {"id": tid, "label": label, "state": state, **({"assignee": agent} if agent else {})}
        self.client.plan(list(self._plan.values()))

    def handle(self, name: str, source: Any, event: Any) -> None:
        try:
            self._handle(name, source, event)
        except Exception:  # never break the crew
            pass

    def _handle(self, name: str, source: Any, event: Any) -> None:
        role = _role(event)
        if name == "CrewKickoffStartedEvent":
            self.client.session_start()
            self._start("crew", f"crew:{getattr(event, 'crew_name', None) or 'crew'}", "plan")
        elif name in ("CrewKickoffCompletedEvent", "CrewKickoffFailedEvent"):
            self._end("crew", "ok" if name == "CrewKickoffCompletedEvent" else "error", getattr(event, "output", None) or getattr(event, "error", None))
            self.client.session_end()
        elif name == "AgentExecutionStartedEvent":
            aid = _agent_id(role)
            if self._last_agent and self._last_agent != aid:
                self.client.handoff(aid, f"{self._last_agent} -> {aid}")
            self._last_agent = aid
            self._start(f"agent:{aid}", f"agent:{role or 'agent'}", "communicate", target=_task_label(event), agent=role)
        elif name in ("AgentExecutionCompletedEvent", "AgentExecutionErrorEvent"):
            ok = name == "AgentExecutionCompletedEvent"
            self._end(f"agent:{_agent_id(role)}", "ok" if ok else "error", getattr(event, "output", None) if ok else getattr(event, "error", None))
        elif name == "TaskStartedEvent":
            tid = _task_id(event)
            self._node(tid, _task_label(event), "active", role)
            self._start(f"task:{tid}", "task", "plan", target=_task_label(event), agent=role)
        elif name in ("TaskCompletedEvent", "TaskFailedEvent"):
            tid = _task_id(event)
            ok = name == "TaskCompletedEvent"
            self._node(tid, _task_label(event), "done" if ok else "failed", role)
            self._end(f"task:{tid}", "ok" if ok else "error", getattr(event, "output", None) if ok else getattr(event, "error", None))
        elif name == "ToolUsageStartedEvent":
            tool = str(getattr(event, "tool_name", None) or "tool")
            args = getattr(event, "tool_args", None)
            self._start(f"tool:{tool}", tool, categorize(tool), target=None if args is None else str(args)[:160], agent=role)
        elif name in ("ToolUsageFinishedEvent", "ToolUsageErrorEvent"):
            tool = str(getattr(event, "tool_name", None) or "tool")
            ok = name == "ToolUsageFinishedEvent"
            self._end(f"tool:{tool}", "ok" if ok else "error", getattr(event, "output", None) if ok else getattr(event, "error", None))
        elif name == "LLMCallStartedEvent":
            model = getattr(event, "model", None)
            self._open["llm"] = self.client.step_start("llm", target=model, category="other", **({"model": model} if model else {}))
        elif name in ("LLMCallCompletedEvent", "LLMCallFailedEvent"):
            self._end("llm", "ok" if name == "LLMCallCompletedEvent" else "error", None if name == "LLMCallCompletedEvent" else getattr(event, "error", None))

    def register(self, bus: Any, events_module: Any) -> None:
        """Subscribes to every known event class present in ``events_module`` (skips the ones this CrewAI lacks)."""
        for name in EVENT_NAMES:
            cls = getattr(events_module, name, None)
            if cls is None:
                continue

            def make(n: str) -> Callable[[Any, Any], None]:
                return lambda source, event: self.handle(n, source, event)

            bus.on(cls)(make(name))


def create_listener(client: Optional[AgentCity] = None, **client_opts: Any) -> Any:
    """Creates and registers a crewai BaseEventListener. Keep a reference to the returned object."""
    import crewai.events as ce  # lazy

    bridge = CrewAIBridge(client, **client_opts)

    class AgentCityListener(ce.BaseEventListener):  # type: ignore[misc,name-defined]
        def __init__(self) -> None:
            self.bridge = bridge
            super().__init__()

        def setup_listeners(self, crewai_event_bus: Any) -> None:
            bridge.register(crewai_event_bus, ce)

    return AgentCityListener()


def approval_hook(client: AgentCity, require_approval_for: Callable[[str, Any], bool]) -> Callable[[Any], Optional[bool]]:
    """before_tool_call hook: returns False (CrewAI blocks the tool) when AgentCity denies."""

    def hook(context: Any) -> Optional[bool]:
        name = str(getattr(context, "tool_name", "tool"))
        tool_input = getattr(context, "tool_input", None)
        try:
            if not require_approval_for(name, tool_input):
                return None
        except Exception:
            return None
        decision = client.request_approval(name, target=None if tool_input is None else str(tool_input)[:160], reason="require_approval_for")
        return False if decision == "deny" else None

    return hook


def install_approval_hook(client: AgentCity, require_approval_for: Callable[[str, Any], bool]) -> Callable[[Any], Optional[bool]]:
    """Registers approval_hook globally via crewai.hooks.register_before_tool_call_hook (lazy import)."""
    from crewai.hooks import register_before_tool_call_hook  # type: ignore  # lazy

    hook = approval_hook(client, require_approval_for)
    register_before_tool_call_hook(hook)
    return hook
