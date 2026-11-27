# AgentCity

**Ve a tus agentes trabajar. Corrígelos en vivo. Comprueba que aprenden.**

La sala de control local para agentes de código: Claude Code, Cursor, Codex, Gemini CLI, ChatGPT (MCP/proxy) y agentes propios (SDK).

## Inicio rápido

```bash
npx agentcity init     # detecta tus agentes, hace backup y conecta los hooks
npx agentcity start    # engine local en http://127.0.0.1:4317 + interfaz web
```

- **Ver**: línea de tiempo, Mapa de Intención, ciudad 3D y TUI.
- **Controlar**: aprobar acciones peligrosas, pausar, podar y aplicar políticas que bloquean de verdad.
- **Aprender**: memoria que solo guarda lecciones verificadas por pruebas, compartida entre IAs vía MCP, con panel de mejora.
- **Repetir y compartir**: cualquier sesión se reproduce como un video; la tarjeta de sesión se copia en Markdown o PNG para el PR.

Demo sin instalar nada: abre la web con `?demo=1`. Documentación: `pnpm docs`.

Todo se queda en tu PC (`~/.agentcity/`). `agentcity uninstall` restaura tu configuración original.

## Desarrollo

```bash
pnpm install
pnpm build
pnpm dev
pnpm lint && pnpm typecheck && pnpm test
```

Especificación de eventos: [docs/spec/eventos.md](docs/spec/eventos.md). Licencia MIT.
