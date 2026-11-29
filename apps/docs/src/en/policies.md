# Policies and approvals

Every `PreToolUse` (or equivalent) reaches `POST /hooks/pre-tool`. The engine evaluates policies in order: **the first enabled policy** whose `action`, `category` and `target` patterns all match wins. No match means `allow`.

- `allow`: the action proceeds.
- `deny`: the agent is really blocked.
- `ask`: a pending approval is created, resolved from the UI, with `agentcity approve|deny <id>` or over WebSocket. If nobody decides within 5 minutes (`APPROVAL_TIMEOUT_MS`), the default action applies.

## `Policy` format

```ts
type Policy = {
  id: string;
  description?: string;
  action?: string;    // regex on the tool name (case-insensitive). Omitted = any
  category?: string;  // regex on step.category
  target?: string;    // regex on the target (file, command, URL); falls back to step.summary
  decision: 'allow' | 'deny' | 'ask';
  enabled?: boolean;
};
```

Safeguards: a pattern longer than 500 characters or an invalid regex never matches, and values are truncated to 4096 characters before matching. Policies are stored in `~/.agentcity/config.json` (key `policies`).

## Default policies

| id | Decision | Covers |
|---|---|---|
| `ask-secret-paths` | `ask` | Writing, executing or testing on secret files: `.env` (except `.example`, `.sample`, `.template`), `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa`/`id_ed25519`/`id_ecdsa`/`id_dsa`, `credentials(.json)` |
| `ask-dangerous-commands` | `ask` | Destructive commands: `rm -rf`, `git push --force`, `git reset --hard`, `git clean -f`, `drop table/database/schema`, `truncate table`, `mkfs`, `dd if=`, fork bomb, `chmod -R 777`, `Remove-Item -Recurse -Force`, `rd /s`, `format C:` |
| `default-allow` | `allow` | Everything else |

## CLI examples

```bash
agentcity policy list
agentcity policy add --decision deny --action "^Bash$" --target "curl .*[|] *sh" --description "No curl | sh"
agentcity policy add --decision ask --category "^write$" --target "package[.]json$"
agentcity policy rm <id>
```

## Approve from your phone

Off by default. To allow or deny from a phone on the same Wi-Fi as the PC:

```bash
agentcity start --mobile                 # random free port
agentcity start --mobile-port 47999      # fixed port
```

The terminal prints a QR code and the link. On the phone you see only the actions waiting for a decision, with **Allow** and **Deny** buttons. The decision is recorded in the audit log as `by: mobile`.

Security:

- It is a separate server. The engine still listens on `127.0.0.1` only; the phone page gives **no** access to events, memory, policies or hooks.
- Every start creates a random 32-byte token carried by the QR code (in the link's `#`, which browsers never send to the server). Without it the API answers 401; after 10 failed attempts it locks for a minute.
- It is plain HTTP: use it only on networks you trust (home or office), never on public Wi-Fi.
- On Windows, the firewall may ask the first time whether Node.js can accept network connections: allow it on **private** networks so the phone can reach it.

## Policy packs (marketplace)

```bash
agentcity pack search                 # official catalog (ships with the CLI: works offline)
agentcity pack install git-cuidadoso  # shows every policy and asks for confirmation
agentcity pack install ./my-pack.json # or your own file
agentcity pack install https://…      # or an https URL, only when you ask (max 256 KB, no redirects)
agentcity pack list | remove <id>
```

Official catalog: **git-cuidadoso** (asks before `push --force`, `reset --hard`, `clean -f`, `rebase` and deleting
branches) and **produccion-segura** (asks before `terraform apply/destroy`, `kubectl`, `helm` and deploys; blocks
`DROP DATABASE`).

Safety rules:

- A policy pack can **only tighten**: every policy must be `deny` or `ask`; an `allow` gets the pack rejected.
- Its policies run **after** yours: if one of your policies with conditions matches, yours wins. A catch-all `allow`
  **without conditions** (like `default-allow`, the last default policy) is not an opinion: packs run before it. In the
  audit log and approvals they show up as `pack:<pack>:<policy>`.
- A theme pack cannot replace the built-in themes (`pueblo`, `neon`, `isla`, `invierno`).
- Catalog packs are checked against their `sha256`. Packs live in `~/.agentcity/packs/<id>.json`; the engine reloads
  them on install/remove (or at the next `agentcity start`).

Format (`agentcityPack: 1`): `kind` (`policies` or `theme`), `id` (lowercase and dashes), `name`, `version` (`1.0.0`),
`description`, optional `author` and `license`, and `policies` (`Policy` format) or `theme`.
