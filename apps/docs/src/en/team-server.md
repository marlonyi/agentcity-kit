# Team server (self-hosted)

Optional. Your team sees its agents in the city **from anywhere**, signing in with the company account (SSO). **You**
host the server, on your machine or your cloud; nothing goes through AgentCity's servers. Each PC decides whether to
join: without `agentcity sync join`, nothing leaves the PC.

## What is shared

The same as the LAN team city: the **kind of step** (action, category and status), the tool, the project and the
agent. **Never** commands, paths, content, plans, approvals or lessons. The server reduces every event again, **writes
no events to disk** (only the latest ones in memory) and gives each person the name that matches their SSO identity:
nobody can pose as someone else.

In the engine, what arrives from the server shows up in the city and the session list **read-only**: it is not stored,
not audited and not matched against your policies.

## Install with Docker

1. Register an OIDC application at your provider (Google Workspace, Okta, Microsoft Entra ID, Keycloak, Authentik…):
   - type *web*, with redirect URI `https://agentcity.your-company.com/auth/callback`;
   - scopes `openid email profile`.
2. Build the image from the repository:

   ```bash
   docker build -f packages/server/Dockerfile -t agentcity-server .
   ```

3. Use `packages/server/docker-compose.example.yml`: it puts the server behind **Caddy**, which gets the HTTPS
   certificate automatically. Fill in the variables and run `docker compose up -d`.

| Variable | Required | Example |
|---|---|---|
| `AGENTCITY_PUBLIC_URL` | yes | `https://agentcity.your-company.com` (https; http only on `localhost`) |
| `AGENTCITY_OIDC_ISSUER` | yes | `https://accounts.google.com` |
| `AGENTCITY_OIDC_CLIENT_ID` / `_CLIENT_SECRET` | yes / almost always | from the OIDC application |
| `AGENTCITY_ADMIN_EMAILS` | yes | `ana@your-company.com,beto@your-company.com` |
| `AGENTCITY_ALLOWED_DOMAINS` | yes (or the next one) | `your-company.com` |
| `AGENTCITY_ALLOW_ANY_DOMAIN` | — | `1` to accept any account at the provider (avoid it with Google) |
| `AGENTCITY_SERVER_DATA` | — | data folder (`/data` in Docker) |
| `AGENTCITY_SERVER_PORT` / `_HOST` | — | `8443` / automatic |

Without Docker: `npm install -g @agent-city/server` and `agentcity-server` (or `agentcity server start`) with the same
variables.

## Join from a PC

1. Open `https://agentcity.your-company.com` and sign in with your company account.
2. Under **Devices**, create a token for your PC. It is shown **only once**.
3. On the PC:

```bash
AGENTCITY_SYNC_TOKEN=acs_… agentcity sync join https://agentcity.your-company.com   # PowerShell: $env:AGENTCITY_SYNC_TOKEN="acs_…"
agentcity start              # "Team server sync ON"
agentcity sync status        # live · sent · dropped
agentcity sync leave         # stop sharing
```

## Security

- **Access.** Sign-in is OIDC SSO with PKCE, a browser-bound `state` and a `nonce`.
  - Only **verified** e-mails of the allowed domains get in.
  - Admins are those in `AGENTCITY_ADMIN_EMAILS`: nobody becomes admin by signing in first.
- **Sessions and devices.**
  - Web sessions are signed cookies (`HttpOnly`, `SameSite=Lax`, `Secure`). Signing out or deactivating someone
    invalidates **all** their sessions.
  - Each PC has its own **device token**. The server only stores its `sha256`; it can be revoked, and revoking it cuts
    its connection at once.
- **Limits.** 100 events/s per person, 3 connections per person and 400 overall. The recent backlog lives only in
  memory.
- **Access log** (sign-ins, tokens, activations and deactivations): the admin sees it on the server page. For rejected
  people only the domain is kept.
- **Deployment.** The image runs as an unprivileged user. Without HTTPS the server only listens on `localhost`.

## API (`SERVER_PROTOCOL = 0.1`)

See [the specification](/en/specification#team-server).
