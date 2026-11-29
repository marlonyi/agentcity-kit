# AgentCity para VS Code / AgentCity for VS Code

Sala de control de AgentCity dentro de VS Code y sus forks (Cursor, Windsurf, VSCodium).
También funciona con los agentes del chat de VS Code (Copilot). Todo es local: la extensión solo habla con
el engine en `http://127.0.0.1:<agentcity.port>` y no envía telemetría.

## Funciones

- **Barra de estado**: engine conectado o no, agentes trabajando (sesiones vivas no pausadas) y aprobaciones
  pendientes (fondo ámbar). Un clic abre la sala de control.
- **Vista lateral "AgentCity"**: un Webview que embebe la sala de control del engine en un iframe. La CSP es
  `default-src 'none'; frame-src <origen del engine>; style-src <cspSource> 'unsafe-inline'; script-src 'nonce-…'`.
  Si el engine no responde, muestra "Iniciar engine", que ejecuta `agentcity start` en una terminal integrada.
- **Notificaciones de aprobación** con Aprobar / Denegar / Ver (WS `/ws`, `POST /approvals/:id`). La extensión
  nunca aprueba sola: si cierras la notificación, la petición sigue pendiente en el engine.
- **Comandos** (`AgentCity: …`): Abrir sala de control, Aprobar pendiente, Denegar pendiente, Pausar sesión,
  Reanudar sesión, Mostrar diferencias de la sesión (diff nativo con un `TextDocumentContentProvider` de esquema
  `agentcity-diff:` alimentado por `GET /sessions/:id/files`), Iniciar engine.
- **Decoración** (`agentcity.highlightActiveFiles`): resalta los archivos que un agente está leyendo o
  escribiendo en este momento.
- **Copilot / chat de VS Code**: Language Model Tools `agentcity_request_approval` (`#agentcityApproval`) y
  `agentcity_recall_lessons` (`#agentcityLessons`). La herramienta de aprobación usa `prepareInvocation` con
  `confirmationMessages`, así que VS Code pide confirmación al usuario antes de enviarla. Después, el engine
  aplica sus políticas (`POST /hooks/pre-tool`), y estas pueden pedir una decisión humana.
- i18n: inglés y español (`package.nls*.json` y `l10n/bundle.l10n.es.json`).

## Ajustes

| Ajuste | Por defecto | Descripción |
| --- | --- | --- |
| `agentcity.port` | 4317 | Puerto del engine local |
| `agentcity.notifications` | true | Notificaciones de aprobación |
| `agentcity.highlightActiveFiles` | true | Resaltar archivos activos |

## Desarrollo

```
pnpm --filter agentcity-vscode build      # esbuild -> dist/extension.js
pnpm --filter agentcity-vscode typecheck
pnpm --filter agentcity-vscode test       # vitest; el módulo vscode se sustituye por test/vscode-mock.ts
pnpm --filter agentcity-vscode package    # npx @vscode/vsce -> apps/vscode/agentcity.vsix
```

`@vscode/vsce` se ejecuta con `npx` y no es una devDependency, porque sus dependencias nativas (`keytar`,
`@vscode/vsce-sign`) tienen scripts de build que el `allowBuilds` de pnpm bloquea en este monorepo.

Para instalarla: `code --install-extension apps/vscode/agentcity.vsix` (en Cursor, `cursor --install-extension …`),
o "Extensions: Install from VSIX…". Para depurarla, abre `apps/vscode` en VS Code y pulsa F5
(Extension Development Host).

## Referencias (documentación oficial consultada)

- API de extensiones: https://code.visualstudio.com/api
- Language Model Tools: https://code.visualstudio.com/api/extension-guides/ai/tools
- Chat participants: https://code.visualstudio.com/api/extension-guides/ai/chat
- Webviews y CSP: https://code.visualstudio.com/api/extension-guides/webview
- Vistas de webview: https://code.visualstudio.com/api/references/contribution-points#contributes.views
- TextDocumentContentProvider (documentos virtuales): https://code.visualstudio.com/api/extension-guides/virtual-documents
- Localización (l10n): https://code.visualstudio.com/api/references/vscode-api#l10n y https://github.com/microsoft/vscode-l10n
- Bundling con esbuild: https://code.visualstudio.com/api/working-with-extensions/bundling-extension
- Publicación / vsce: https://code.visualstudio.com/api/working-with-extensions/publishing-extension
