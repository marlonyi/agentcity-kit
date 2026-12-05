# Brief común para los agentes de implementación

Repo: C:/Users/Lenovo/agentcity-kit/agentcity-kit (Windows, Node 22, pnpm 11, monorepo pnpm + turbo).
Lee primero: CLAUDE.md, docs/spec/eventos.md, packages/spec/src/*.ts (schema, secrets, build, protocol).

## Contrato
- `@agent-city/spec` ya existe y está compilado. Úsalo como `"@agent-city/spec": "workspace:*"`.
  Exporta: AgentEventSchema, parseEvent, createEvent, categorize, redactSecrets, redactDeep, isSecretPath,
  tipos AgentEvent/PlanNode/Policy/Lesson/PendingApproval/SessionSummary/ServerMessage/ClientMessage...,
  DEFAULT_PORT (4317), engineUrl(), HOOK_CONNECT_TIMEOUT_MS, APPROVAL_TIMEOUT_MS.
- El protocolo HTTP/WS del engine está en packages/spec/src/protocol.ts. NO lo cambies; si necesitas algo
  más, agrégalo en tu paquete y anótalo en tu informe final.

## Plantilla de paquete Node
package.json: "type": "module", main dist/index.js, types dist/index.d.ts, exports ".",
scripts: build "tsc -p tsconfig.json", typecheck "tsc -p tsconfig.json --noEmit", test "vitest run".
tsconfig.json: extends ../../tsconfig.base.json (o ../../../ en adapters), outDir dist, rootDir src, include ["src"].
API pública desde src/index.ts. Tests en test/*.test.ts con vitest.

## Reglas
- Toca SOLO tus carpetas. No edites archivos de la raíz ni de otros paquetes (el orquestador integra).
- Para instalar deps: edita tu package.json y ejecuta `pnpm install` en la raíz. Si falla por bloqueo
  concurrente del lockfile, espera unos segundos y reintenta. Si un paquete pide build script, avisa en el informe.
- TypeScript estricto, código en inglés, textos de UI con i18n es/en.
- Rutas con os.homedir() y path.join. Datos en ~/.agentcity/ (respeta AGENTCITY_HOME si está definida, útil en tests).
- Nada sale del PC: el engine escucha solo en 127.0.0.1.
- Filtra secretos (redactDeep) antes de guardar o mostrar eventos.
- Terminar con: build, typecheck y tests de tu paquete en verde (`pnpm --filter <pkg> build|typecheck|test`)
  y `pnpm exec eslint <tu carpeta>` sin errores.
- Informe final breve: qué hiciste, API pública, cómo probarlo, pendientes.
