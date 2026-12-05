# @agent-city/desktop

App de escritorio de AgentCity hecha con Tauri v2: ventana con la sala de control, engine local como sidecar, icono en la bandeja, notificaciones de aprobación y atajo global. Funciona solo en local y no envía telemetría.

## Qué hace

| Función | Cómo |
| --- | --- |
| Ventana principal | Abre `ui/index.html`, una pantalla de carga local sin scripts (`frontendDist: ../ui`). Cuando `GET /health` responde, navega a `http://127.0.0.1:4317/?view=control`, que es la web exportada (`apps/web/out`) que sirve el engine/cli. Solo deja navegar a la pantalla de carga y al engine local (`on_navigation`). |
| Engine | Si ya hay un engine AgentCity en `AGENTCITY_PORT` (4317 por defecto), lo reutiliza. Si no, ejecuta `agentcity start`. Al salir solo detiene el proceso que arrancó él (en Windows mata el árbol de procesos con `taskkill /T`). Si el CLI no está instalado, la pantalla de carga explica cómo instalarlo (`npm install -g @agent-city/cli`). |
| Bandeja | Menú con Abrir, Aprobaciones pendientes (n), Pausar todas las sesiones y Salir. El icono se vuelve ámbar mientras haya aprobaciones pendientes. Cerrar la ventana la oculta en la bandeja. |
| Notificaciones | Avisa una vez por cada `requestId` nuevo de `GET /approvals`. **Nunca aprueba sola**: todos los caminos solo abren la puerta de aprobación (`?view=control&approval=<id>`). |
| Atajo global | `CommandOrControl+Shift+A` por defecto. Se configura en `~/.agentcity/config.json` (se respeta `AGENTCITY_HOME`): `{ "desktop": { "shortcut": "Alt+Shift+K", "lang": "es" } }` |
| Seguridad | La capability `main` tiene `permissions: []`: la pantalla de carga no tiene scripts y la página del engine no recibe IPC. La bandeja, las notificaciones y el atajo se manejan desde Rust. La CSP solo permite `'self'` y `127.0.0.1:4317`. El cliente HTTP (`ureq`, sin TLS) solo habla con loopback. |

Limitación de Tauri: en escritorio, el plugin de notificaciones no informa de los clics (la Actions API es solo para móvil). Por eso, si la ventana recibe el foco en los 30 s siguientes a una notificación, se abre la puerta de esa aprobación. También se puede abrir desde la bandeja con Aprobaciones pendientes (n).

## Estructura

- `src/`: lógica TS que se prueba con vitest sin Rust (cliente del engine, estado de la bandeja, parser de aprobaciones, config). `src-tauri/src/{engine,tray_state,config}.rs` la replica y tiene sus propios `cargo test`.
- `src-tauri/`: la app Tauri (`lib.rs` contiene la ventana, el sidecar, la bandeja, las notificaciones y el atajo).
- `ui/`: la pantalla de carga local.
- `scripts/cargo.mjs`: ejecuta `cargo check|test` solo si cargo existe; si no existe, avisa y sale con 0.
- `scripts/gen-icons.mjs`: iconos de relleno, incluidos los de bandeja normal y ámbar. Para los iconos finales: `pnpm icons:release` (`tauri icon`).

## Scripts

```
pnpm --filter @agent-city/desktop build      # solo TS (tsc): la tarea turbo build no necesita Rust
pnpm --filter @agent-city/desktop typecheck  # tsc + cargo check (si hay cargo)
pnpm --filter @agent-city/desktop test       # vitest + cargo test (si hay cargo)
pnpm --filter @agent-city/desktop dev        # tauri dev
pnpm --filter @agent-city/desktop build:app  # tauri build (instaladores)
```

Antes de `build:app` en macOS hay que ejecutar `pnpm icons:release` para generar `icon.icns`. El CI ya lo hace.

## Requisitos (no se instalan solos)

- Rust stable 1.90 o superior, con [rustup](https://rustup.rs).
- Windows: Microsoft C++ Build Tools (carga de trabajo "Desktop development with C++") y WebView2 (ya viene en Windows 10/11).
- macOS: Xcode Command Line Tools (`xcode-select --install`).
- Linux (Debian/Ubuntu): `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf build-essential`.

## CI

`.github/workflows/desktop.yml` compila en Windows, macOS (universal) y Ubuntu con `tauri-apps/tauri-action` y sube los paquetes como artefactos. Es un workflow aparte de `ci.yml`.

## Documentación oficial de Tauri v2 consultada

- Requisitos previos: https://v2.tauri.app/start/prerequisites/
- Bandeja del sistema: https://v2.tauri.app/learn/system-tray/
- Plugin de notificaciones: https://v2.tauri.app/plugin/notification/
- Plugin de atajo global: https://v2.tauri.app/plugin/global-shortcut/
- Capabilities y permisos: https://v2.tauri.app/security/capabilities/
- CSP: https://v2.tauri.app/security/csp/
- Configuración (`tauri.conf.json`): https://v2.tauri.app/reference/config/
- Iconos: https://v2.tauri.app/develop/icons/
- Sidecars y procesos externos: https://v2.tauri.app/develop/sidecar/
- GitHub Actions (tauri-action): https://v2.tauri.app/distribute/pipelines/github/
