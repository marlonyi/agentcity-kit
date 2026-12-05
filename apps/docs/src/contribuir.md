# Contribuir

Monorepo pnpm + Turborepo, TypeScript estricto, Node 20+.

```bash
pnpm install
pnpm build
pnpm dev            # engine + web
pnpm lint && pnpm typecheck && pnpm test
pnpm test:contract  # tests de contrato de cada adaptador contra la spec
```

Convenciones: código en inglés, textos de UI con i18n (es y en), API pública desde `src/index.ts`, rutas con `os.homedir()` y `path.join`, Conventional Commits y un PR por funcionalidad con tests.

## Escribir un adaptador nuevo en una tarde

1. **Crea el paquete** en `packages/adapters/<nombre>` con `"type": "module"`, la dependencia `"@agent-city/spec": "workspace:*"` y los scripts `build`, `typecheck`, `test` y `test:contract`.
2. **Escribe `translate(input)`**: una función pura que convierte el payload nativo del agente en `AgentEvent[]` con `createEvent`. Usa `categorize` para la categoría y `redactSecrets` en `target` y `summary` (máx. 200 caracteres).
3. **Envía al engine**: eventos normales a `POST /events` sin esperar; acciones que requieren permiso a `POST /hooks/pre-tool`, traduciendo `allow`/`deny` al formato del agente. Usa `engineUrl()`.
4. **Nunca rompas al agente**: timeout de conexión `HOOK_CONNECT_TIMEOUT_MS` (40 ms); si el engine no responde, permite la acción y sal con código 0, sin stderr.
5. **Instalación reversible**: fusión idempotente en la configuración del agente, backup en `~/.agentcity/backups/` y desinstalación que restaura.
6. **Tests de contrato**: guarda payloads reales en `test/fixtures/*.json` y valida cada evento traducido con `parseEvent`:

```ts
import { parseEvent } from '@agent-city/spec';

for (const e of translate(fixture)) {
  const r = parseEvent(e);
  expect(r.ok, r.ok ? '' : r.error).toBe(true);
}
```

7. Antes del PR: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:contract`.
