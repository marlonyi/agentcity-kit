# Contributing

pnpm + Turborepo monorepo, strict TypeScript, Node 20+.

```bash
pnpm install
pnpm build
pnpm dev            # engine + web
pnpm lint && pnpm typecheck && pnpm test
pnpm test:contract  # each adapter's contract tests against the spec
```

Conventions: code in English, UI text with i18n (es and en), public API from `src/index.ts`, paths with `os.homedir()` and `path.join`, Conventional Commits and one PR per feature, with tests.

## Write a new adapter in an afternoon

1. **Create the package** in `packages/adapters/<name>` with `"type": "module"`, the dependency `"@agent-city/spec": "workspace:*"` and the scripts `build`, `typecheck`, `test` and `test:contract`.
2. **Write `translate(input)`**: a pure function that turns the agent's native payload into `AgentEvent[]` with `createEvent`. Use `categorize` for the category and `redactSecrets` on `target` and `summary` (max 200 characters).
3. **Send to the engine**: regular events to `POST /events`, fire-and-forget; actions that need permission to `POST /hooks/pre-tool`, translating `allow`/`deny` into the agent's format. Use `engineUrl()`.
4. **Never break the agent**: connect timeout `HOOK_CONNECT_TIMEOUT_MS` (40 ms); if the engine does not answer, allow the action and exit 0, no stderr.
5. **Reversible install**: idempotent merge into the agent's config, backup in `~/.agentcity/backups/` and an uninstall that restores it.
6. **Contract tests**: store real payloads in `test/fixtures/*.json` and validate every translated event with `parseEvent`:

```ts
import { parseEvent } from '@agent-city/spec';

for (const e of translate(fixture)) {
  const r = parseEvent(e);
  expect(r.ok, r.ok ? '' : r.error).toBe(true);
}
```

7. Before the PR: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:contract`.
