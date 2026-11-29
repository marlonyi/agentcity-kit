"""Event construction per docs/spec/eventos.md (spec v0.1). Mirrors packages/spec/src/build.ts."""
import os
import re
import secrets as _rand
import threading
import time
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from .secrets import redact_deep

SPEC_VERSION = "0.1"
DEFAULT_PORT = 4317
DEFAULT_HOST = "127.0.0.1"
STEP_CATEGORIES = ("search", "read", "write", "execute", "test", "plan", "communicate", "other")

_CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
_lock = threading.Lock()
_last = [0, 0]  # last ms, last random (monotonic ULIDs within the same ms)


def new_id() -> str:
    """Monotonic ULID (26 chars, Crockford base32)."""
    with _lock:
        ms = int(time.time() * 1000)
        if ms == _last[0]:
            _last[1] = (_last[1] + 1) & ((1 << 80) - 1)
        else:
            _last[0], _last[1] = ms, int.from_bytes(_rand.token_bytes(10), "big")
        n = (ms << 80) | _last[1]
    return "".join(_CROCKFORD[(n >> (5 * i)) & 31] for i in range(25, -1, -1))


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def engine_url(port: Optional[int] = None) -> str:
    if port is None:
        try:
            port = int(os.environ.get("AGENTCITY_PORT", "")) or DEFAULT_PORT
        except ValueError:
            port = DEFAULT_PORT
    return f"http://{DEFAULT_HOST}:{port}"


def categorize(action: str) -> str:
    """Maps common tool names (any provider) to a spec category."""
    a = action.lower()
    if "test" in a:
        return "test"
    if re.match(r"^(grep|glob|find|ls|list|codebase_search|file_search)", a) or "search" in a:
        return "search"
    if re.match(r"^(read|view|cat|webfetch|fetch|notebookread|open)", a):
        return "read"
    if re.match(r"^(write|edit|multiedit|notebookedit|create|apply_patch|patch|delete|str_replace|replace)", a):
        return "write"
    if re.match(r"^(bash|shell|powershell|exec|run|terminal|command)", a):
        return "execute"
    if re.search(r"(todo|plan)", a):
        return "plan"
    if re.match(r"^(task|agent|sendmessage|ask|notify|message)", a):
        return "communicate"
    return "other"


def _drop_none(v: Any) -> Any:
    if isinstance(v, dict):
        return {k: _drop_none(x) for k, x in v.items() if x is not None}
    if isinstance(v, (list, tuple)):
        return [_drop_none(x) for x in v]
    return v


def create_event(kind: str, source: Dict[str, Any], session: Dict[str, Any], agent: Dict[str, Any], **extra: Any) -> Dict[str, Any]:
    """Creates a spec-compliant event with id/ts, truncated summary and secrets removed."""
    ev: Dict[str, Any] = {"v": SPEC_VERSION, "id": new_id(), "ts": now_iso(), "source": source, "session": session, "agent": agent, "kind": kind}
    ev.update(_drop_none(extra))
    step = ev.get("step")
    if isinstance(step, dict):
        s = step.get("summary")
        if isinstance(s, str) and len(s) > 200:
            ev["step"] = {**step, "summary": s[:199] + "…"}
        if ev["step"].get("category") not in STEP_CATEGORIES:
            ev["step"]["category"] = "other"
    return redact_deep(ev)
