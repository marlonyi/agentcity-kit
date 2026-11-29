"""Secret filtering. Mirrors packages/spec/src/secrets.ts (same patterns); keep both in sync."""
import re
from typing import Any

REDACTED = "[REDACTED]"

TOKEN_PATTERNS = [
    re.compile(r"sk-ant-[A-Za-z0-9_-]{10,}"),  # Anthropic
    re.compile(r"sk-(?:proj-)?[A-Za-z0-9_-]{20,}"),  # OpenAI
    re.compile(r"gh[pousr]_[A-Za-z0-9]{20,}"),  # GitHub
    re.compile(r"github_pat_[A-Za-z0-9_]{20,}"),
    re.compile(r"AKIA[0-9A-Z]{16}"),  # AWS access key id
    re.compile(r"AIza[0-9A-Za-z_-]{35}"),  # Google API key
    re.compile(r"xox[abprs]-[A-Za-z0-9-]{10,}"),  # Slack
    re.compile(r"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"),  # JWT
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----"),
]

AUTH_HEADER = re.compile(r"\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{8,}", re.I)
URL_CREDS = re.compile(r"\b((?:https?|postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp)://[^:/\s@]+:)[^@\s]+@", re.I)
ASSIGNMENT = re.compile(
    r"\b([A-Za-z0-9_.-]*(?:SECRET|TOKEN|PASSWORD|PASSWD|PWD|API[_-]?KEY|PRIVATE[_-]?KEY|ACCESS[_-]?KEY|CREDENTIALS?)[A-Za-z0-9_]*)"
    r"([\"']?\s*[:=]\s*[\"']?)([^\s\"'&;,]+)",
    re.I,
)
CLI_FLAG = re.compile(r"(--(?:password|token|api-key|secret)[=\s]+)(\S+)", re.I)


def redact_secrets(text: str) -> str:
    """Removes tokens, keys and credentials from a string."""
    out = text
    for p in TOKEN_PATTERNS:
        out = p.sub(REDACTED, out)
    out = AUTH_HEADER.sub(lambda m: f"{m.group(1)} {REDACTED}", out)
    out = URL_CREDS.sub(lambda m: f"{m.group(1)}{REDACTED}@", out)
    out = ASSIGNMENT.sub(lambda m: m.group(0) if m.group(3) == REDACTED else f"{m.group(1)}{m.group(2)}{REDACTED}", out)
    out = CLI_FLAG.sub(lambda m: f"{m.group(1)}{REDACTED}", out)
    return out


def is_secret_path(p: str) -> bool:
    """True for paths whose content must never be shown or stored (.env, key files)."""
    base = re.split(r"[\\/]", p)[-1]
    if re.match(r"^\.env(\..*)?$", base, re.I):
        return not re.search(r"\.(example|sample|template)$", base, re.I)
    return bool(
        re.search(r"\.(pem|key|p12|pfx)$", base, re.I)
        or re.match(r"^id_(rsa|ed25519|ecdsa|dsa)$", base)
        or re.match(r"^credentials(\.json)?$", base, re.I)
    )


def redact_deep(value: Any) -> Any:
    """Deeply redacts every string inside a value (returns a copy)."""
    if isinstance(value, str):
        return redact_secrets(value)
    if isinstance(value, (list, tuple)):
        return [redact_deep(v) for v in value]
    if isinstance(value, dict):
        return {k: redact_deep(v) for k, v in value.items()}
    return value
