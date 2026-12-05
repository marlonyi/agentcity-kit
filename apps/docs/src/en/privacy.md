# Privacy and security

## Local first

- The engine listens only on `127.0.0.1`; no data leaves your machine unless you enable sync.
- Data lives in `~/.agentcity/`: `memory.db`, `replays/`, `config.json`, `backups/`.

## Secret filter

`redactSecrets` and `redactDeep` (from `@agent-city/spec`) run before events are stored or shown. They detect, among others: Anthropic and OpenAI keys, GitHub tokens, AWS and Google keys, Slack tokens, JWTs, PEM private keys, `Bearer`/`Basic`/`Token` headers, credentials in URLs (`postgres://user:pass@...`), assignments such as `API_KEY=...` or `PASSWORD=...` and the flags `--password`, `--token`, `--api-key`, `--secret`. `isSecretPath` recognizes `.env*` (except `.example`/`.sample`/`.template`), `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa` and similar, and `credentials(.json)`.

The proxy never logs headers or bodies, and the Cursor hook never sends file contents or tool output.

## CORS and WebSocket

Requests carrying an `Origin` header are accepted only from allowed origins (otherwise `403`); the same applies to the WebSocket. Allowed: the engine's own origin, those listed in `AGENTCITY_ALLOWED_ORIGINS` (comma separated) and, outside production, `http://localhost:3000` and `http://127.0.0.1:3000`. `agentcity start` runs in production mode.

## Backups

`init` backs up any third-party config before touching it; `uninstall` restores it exactly.

## Never break the agent

If the engine is not running, hooks exit in under 50 ms (40 ms connect timeout), without blocking and without visible errors.

## Team city (optional)

Off by default. `agentcity start --team [--team-name N] [--team-port P]` opens a separate server on your local network
that shares, with a new token on every start, **only** this from your events: event kind, time, tool, session id and
project, agent id and role, and the step's action (`Bash`, `Edit`…), category and status.

Commands and paths (`target`), summaries, `cwd`, plans, approvals and lessons are **never** shared, nor anything you
receive from other teammates.

To follow someone: `agentcity team add "<link>"` (your teammate sees the link when starting), then `agentcity team list`
or `agentcity team rm <name>`. Links are kept in `~/.agentcity/config.json`, readable only by your user. What you
receive is shown in the city and the session list, read-only, and is **not** stored in `memory.db`, not audited and not
matched against your policies.

It is plain HTTP: use it only on trusted networks. On Windows the firewall may ask the first time; allow it on **private**
networks.
