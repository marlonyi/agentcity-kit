<div align="center">

<img src="docs/assets/hero.svg" alt="AgentCity" width="100%"/>

<a href="#-instalación-paso-a-paso"><img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=20&pause=900&color=FF4F00&center=true&vCenter=true&width=680&lines=Orquestaci%C3%B3n+3-tier+y+ahorro+de+tokens+multimodelo;Claude+Code+%C2%B7+Antigravity+%C2%B7+Cursor+%C2%B7+Gemini+CLI+%C2%B7+Codex;Local+primero.+Control+real.+Open+source+(MIT)" alt="AgentCity AC-01"/></a>

![Node](https://img.shields.io/badge/Node-22.13%2B-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-estricto-3178C6?logo=typescript&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-workspaces-F69220?logo=pnpm&logoColor=white)
[![npm](https://img.shields.io/npm/v/@agent-city/cli?label=npm&color=cb3837&logo=npm)](https://www.npmjs.com/package/@agent-city/cli)
![Licencia](https://img.shields.io/badge/licencia-MIT-ff4f00)
![Local](https://img.shields.io/badge/datos-100%25%20locales-22c55e)
![Spec](https://img.shields.io/badge/spec%20de%20eventos-v0.1-f472b6)
![Protocolo](https://img.shields.io/badge/protocolo%20engine-v0.6-7dd3fc)

</div>

---

## 💰 En una frase

**AgentCity (AC-01)** es una consola local de control, telemetría y ahorro de tokens para tus agentes de programación (**Claude Code**, **Antigravity**, **Cursor**, **Gemini CLI**, **Codex CLI** y cualquier API vía Proxy): aplica **orquestación en 3 niveles** (el modelo más capaz planifica/orquesta, el equilibrado ejecuta y el rápido lee/busca), bloquea comandos peligrosos antes de ejecutarse, detecta bucles, comparte memoria verificada por tests y te muestra en vivo qué hace cada agente y cuánto cuesta. **100 % local-first y open source (MIT).**

---

## 📑 Índice

1. [Orquestación en 3 niveles por proveedor](#-orquestación-en-3-niveles-por-proveedor-diciembre-2026)
2. [Instalación paso a paso](#-instalación-paso-a-paso)
3. [Guía detallada por agente / IDE / CLI](#-guía-detallada-por-agente--ide--cli)
4. [Proxy local multimodelo y Router Activo (:4318)](#-proxy-local-multimodelo-y-router-activo-4318)
5. [Guía de la Consola Web AC-01](#-guía-de-la-consola-web-ac-01)
6. [Referencia completa de comandos CLI](#-referencia-completa-de-comandos-cli)
7. [Variables de entorno](#-variables-de-entorno)
8. [Memoria verificada, máquina del tiempo y equipo](#-memoria-verificada-máquina-del-tiempo-y-equipo)
9. [Cómo verificar que todo funciona](#-cómo-verificar-que-todo-funciona)
10. [Principios, arquitectura y desarrollo](#-principios-no-negociables)

---

## 🎼 Orquestación en 3 niveles por proveedor (diciembre 2026)

El fuerte de AgentCity es asignar **el modelo justo a cada fase** en todos los ecosistemas y medir el ahorro real frente al modelo *Frontier* de **su propio proveedor** (nunca compara Gemini ni OpenAI contra Opus):

| Proveedor | 1. Orquestador *(Planificar / Revisar)* | 2. Ejecutor *(Programar / Tests)* | 3. Lector *(Explorar / Buscar)* | Baseline de ahorro |
| :--- | :--- | :--- | :--- | :--- |
| **Anthropic** *(Claude Code)* | `claude-opus-5-5` *(o `fable-5-2`)* | `claude-sonnet-5-5` | `claude-haiku-5-5` | **Ahorro vs Opus** |
| **OpenAI** *(Codex / Cursor)* | `gpt-6.2-astra` | `gpt-6.2-sol` | `gpt-6-luna` *(o `6.1-terra`)* | **Ahorro vs Frontier** |
| **Google** *(Antigravity / Gemini CLI)* | `gemini-4-carbon` *(o `3-pro-preview`)* | `gemini-4-neon` *(o `3.8-flash`)* | `gemini-4-hydrogen` *(o `3.5-flash-lite`)* | **Ahorro vs Pro** |

| Medido en este repo (tarea grande en Claude Code) | Coste | Calidad |
|---|---|---|
| Solo Opus | $0,99 | tests 14/14 |
| **`opusplan` (`agentcity models on`)** | **$0,63 (−36 %)** | tests 14/14 |
| Opus orquestando subagentes (`models on --team`) | $0,98 | tests 14/14 |

> En Antigravity con `Gemini 4 Neon` + subagentes `Gemini 4 Hydrogen`, el ahorro medido frente a correr toda la sesión en `Gemini 4 Carbon` es de **50 %**.

---

## 🚀 Instalación paso a paso

### Requisitos
- **Node.js 22.13 o superior** (el motor usa `node:sqlite` nativo).
- **pnpm 11+** (solo si compilas desde el código fuente).
- Compatible con **Windows (PowerShell / Git Bash)**, **macOS** y **Linux**.

### Opción A — Instalación rápida desde npm

```bash
# Instalación global (recomendado para usar el comando `agentcity` en cualquier carpeta)
npm install -g @agent-city/cli

# 1. Detecta tus IDEs y CLIs instalados, hace backup automático y conecta hooks + MCP
agentcity init

# 2. Activa la orquestación 3-tier en todos tus entornos detectados
agentcity models on

# 3. Arranca el motor en segundo plano (sin dejar terminal abierta) y abre http://127.0.0.1:4317
agentcity start --daemon --open

# 4. (Opcional) Activa auto-arranque silencioso al encender tu PC (Windows / macOS / Linux)
agentcity autostart on
```

*(También puedes correrlo sin instalar globalmente con `npx @agent-city/cli init` y `npx @agent-city/cli start`.)*

### Opción B — Instalación desde el código fuente (monorepo)

```bash
git clone https://github.com/marlonyi/agentcity-kit.git
cd agentcity-kit
pnpm install
pnpm build

# Conectar todos los IDEs y CLIs instalados en tu PC (con backup automático)
node packages/cli/dist/bin.js init

# Activar orquestación 3-tier multimodelo
node packages/cli/dist/bin.js models on

# Arrancar el motor local + consola web en http://127.0.0.1:4317
node packages/cli/dist/bin.js start
```

#### Crear el alias `agentcity` (opcional si usas código fuente)

**Git Bash / macOS / Linux (`~/.bashrc` o `~/.zshrc`):**
```bash
echo 'alias agentcity="node ~/ruta/a/agentcity-kit/packages/cli/dist/bin.js"' >> ~/.bashrc
source ~/.bashrc
```
*(En Windows con Git Bash, si no carga `.bashrc` al abrir, añade `. ~/.bashrc` dentro de `~/.bash_profile`.)*

**Windows PowerShell (`$PROFILE`):**
```powershell
function agentcity { node "C:\ruta\a\agentcity-kit\packages\cli\dist\bin.js" @args }
```

---

## 🔌 Guía detallada por agente / IDE / CLI

`agentcity init` detecta automáticamente qué herramientas tienes instaladas, guarda un backup en `~/.agentcity/backups/<fecha>/` y configura cada una. Con `agentcity uninstall` restauras todo exactamente como estaba.

### 1. Claude Code
- **Archivos que configura `agentcity init`:**
  - `~/.claude/settings.json` → hooks (`PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `SessionStart`, `Stop`, `SubagentStop`).
  - Servidor MCP `agentcity` en alcance de usuario (`consultar_memoria`, `recordar`, `aceptar_propuesta`, `pedir_aprobacion`, `reportar_paso`, `reportar_plan`).
- **Orquestación de modelos:**
  - `agentcity models on` → activa `opusplan` (Opus planifica, Sonnet ejecuta).
  - `agentcity models on --team` → instala subagentes `~/.claude/agents/agentcity-lector.md` (Haiku) y `agentcity-trabajador.md` (Sonnet) orquestados por Opus.
- **Consumo de tokens:** **100 % automático** — el motor lee `~/.claude/projects/.../*.jsonl` (agente principal y subagentes).
- **Cómo usarlo:** abre una sesión nueva de `claude` mientras `agentcity start` está corriendo.

### 2. Antigravity (Google Gemini 4)
- **Archivos que configura `agentcity init`:**
  - `~/.gemini/config/hooks.json` → hooks nativos de ciclo de vida (`SessionStart`, `PreToolUse`, `PostToolUse`, `Stop`) con bloqueo real y captura de cada herramienta (`read_file`, `edit_file`, `write_file`, `run_command`, `invoke_subagent`, etc.).
  - `~/.gemini/config/mcp_config.json` → servidor MCP `agentcity` con `AGENTCITY_SOURCE=antigravity` y `AGENTCITY_MODEL=gemini-4-neon`.
- **Orquestación de modelos:**
  - `agentcity models on` → instala `~/.gemini/config/rules/agentcity-orchestration.md` (`trigger: always_on`) con la regla 3-tier (`Gemini 4 Carbon` planifica → `Gemini 4 Neon` ejecuta → `Gemini 4 Hydrogen` lee/busca).
- **Consumo de tokens:** **100 % automático** — el hook envía `transcriptPath` y el motor lee `input_tokens`, `output_tokens`, `cache_read_tokens` y `model` directamente del `transcript.jsonl` de Antigravity (incluyendo subagentes).
- **Activación tras `init`:** recarga Antigravity (`Ctrl + Shift + P` → `Developer: Reload Window` o cierra y abre).

### 3. Cursor
- **Archivos que configura `agentcity init`:**
  - `~/.cursor/hooks.json` → **12 hooks nativos** (`sessionStart`, `sessionEnd`, `beforeSubmitPrompt`, `beforeShellExecution`, `afterShellExecution`, `beforeMCPExecution`, `afterMCPExecution`, `beforeReadFile`, `afterFileEdit`, `subagentStart`, `subagentStop`, `stop`).
  - `~/.cursor/mcp.json` → servidor MCP `agentcity`.
- **Orquestación de modelos:**
  - `agentcity models on` → instala `~/.cursor/rules/agentcity-orchestration.mdc` (`alwaysApply: true`) con la matriz 3-tier para Anthropic, OpenAI y Google.
- **Consumo de tokens y enrutamiento activo (BYOK):** si usas tu propia API key en Cursor, apunta la *Override Base URL* a `http://127.0.0.1:4318` (Proxy local) con `AGENTCITY_PROXY_ROUTE=auto` o `orchestrate`.
- **Activación tras `init`:** recarga Cursor y verifica en **Settings → MCP** que `agentcity` aparece activo.

### 4. Gemini CLI
- **Archivos que configura `agentcity init`:**
  - `~/.gemini/settings.json` → hooks (`SessionStart`, `SessionEnd`, `BeforeAgent`, `AfterAgent`, `BeforeTool`, `AfterTool`, `Notification`) con bloqueo real en `BeforeTool` y captura automática de `model` + servidor MCP `agentcity`.
- **Orquestación de modelos:**
  - `agentcity models on` → instala `~/.gemini/agentcity-orchestration.md` (`gemini-4-carbon` / `3-pro` → `gemini-4-neon` / `3.8-flash` → `gemini-4-hydrogen` / `3.5-flash-lite`).
- **Consumo de tokens en vivo:** apunta `GEMINI_BASE_URL=http://127.0.0.1:4318` al proxy local para medir tokens exactos y activar el router automático.

### 5. Codex CLI (OpenAI)
- **Archivos que configura `agentcity init`:**
  - `~/.codex/hooks.json` y `~/.codex/config.toml` → hooks (`SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `SubagentStart`, `SubagentStop`, `Stop`) + MCP `agentcity`.
- **Orquestación de modelos:**
  - `agentcity models on` → instala `~/.codex/agentcity-orchestration.md` (`gpt-6.2-astra` → `gpt-6.2-sol` → `gpt-6-luna`).
- **Consumo de tokens en vivo:** apunta `OPENAI_BASE_URL=http://127.0.0.1:4318` al proxy local.

### 6. Agentes propios (SDK, Python, LangGraph, OpenTelemetry)
- **TypeScript SDK (`packages/adapters/sdk`):** incluye el cliente de eventos y el **Director** presupuestario (`researcher`, `coder`, `tester`). Ver [`packages/adapters/sdk/README.md`](packages/adapters/sdk/README.md).
- **Python SDK (`packages/adapters/python`)** y **LangGraph (`packages/adapters/langgraph`)**: instrumentación directa al motor local `:4317`.

---

## 🌐 Proxy local multimodelo y Router Activo (`:4318`)

El proxy HTTP local ([`packages/adapters/proxy`](packages/adapters/proxy/src/proxy.ts)) intercepta llamadas a las APIs de **OpenAI**, **Anthropic** y **Google Gemini** (JSON y SSE streaming), alimenta `session.usage` en el motor con tokens reales y permite **ahorro automático en vuelo** sin romper llamadas complejas:

### Arrancar el proxy

```bash
# Modo observación (mide tokens, herramientas y costes reales)
node packages/adapters/proxy/dist/bin.js

# Modo ahorro automático (degrada turnos simples y al llegar al 80 % del presupuesto)
AGENTCITY_PROXY_ROUTE=auto AGENTCITY_PROXY_BUDGET=200000 node packages/adapters/proxy/dist/bin.js

# Modo orquestación 3-tier por rol (usa cabecera x-agentcity-role: orchestrator | executor | reader)
AGENTCITY_PROXY_ROUTE=orchestrate AGENTCITY_PROXY_BUDGET=200000 node packages/adapters/proxy/dist/bin.js
```

### Apuntar cualquier cliente al proxy

```bash
export OPENAI_BASE_URL=http://127.0.0.1:4318
export ANTHROPIC_BASE_URL=http://127.0.0.1:4318
export GEMINI_BASE_URL=http://127.0.0.1:4318
```

- **Seguridad garantizada:** si la petición incluye `thinking`, `reasoning_effort: "high"` o `thinkingConfig`, el router **no la degrada**. Si el motor está caído o hay un JSON inesperado, reenvía la petición original intacta.
- **Transparencia:** cada redirección devuelve cabeceras `x-agentcity-routed-from`, `x-agentcity-routed-to` y `x-agentcity-route-reason`, y queda registrada en la consola.

---

## 🖥️ Guía de la Consola Web AC-01

<p align="center">
  <img src="docs/assets/control-room.png" alt="AgentCity AC-01 — Sala de Control en modo Oscuro Grafito" width="49%"/>
  <img src="docs/assets/memory-autonomous.png" alt="AgentCity AC-01 — Memoria 100 % Autónoma" width="49%"/>
</p>

Al arrancar `agentcity start` *(o `agentcity start --daemon`)*, abre **http://127.0.0.1:4317** *(o prueba sin instalar nada abriendo `?demo=1`)*.

### Navegación y vistas (barra lateral izquierda)
- **Control:** vista principal *full-bleed* dividida en 4 zonas:
  1. **Franja superior de telemetría** (*Recharts + NumberFlow*): `TOKENS SESIÓN`, `AHORRO VS OPUS / PRO / FRONTIER`, `AGENTES ACTIVOS`, `EVENTOS` y gráfica de modelos en vivo.
  2. **Columna `Sesiones` y `Agentes`:** lista con logo de marca por proveedor (Anthropic terracota, Gemini azul, OpenAI esmeralda, Cursor índigo) e insignia exacta de modelo (`Opus 5.5`, `Sonnet 5.5`, `Gemini 4 Neon`, `GPT-6.2 Sol`, etc.).
  3. **Escenario central (`Enfoque` / `Ciudad` + `Repetición` + `Línea de tiempo`):** en `Enfoque` ves solo la sesión seleccionada; en `Ciudad` ves todas las sesiones activas; con el fader de `Repetición` rebobinas paso a paso y en la `Línea de tiempo` filtras por categoría, agente o estado.
  4. **Inspector derecho (`Puerta de aprobación` + `Mapa de intención`):** cuando un comando requiere permiso, se ilumina con botones **`Aprobar [A]`** y **`Denegar [D]`**; debajo se muestra el árbol del plan del agente.
- **Estudio 3D (`STUDIO-3D // AC-01`):** maqueta arquitectónica 3D a pantalla completa (*Three.js + React Three Fiber*, 100 % local sin CDNs externos, sincronizada con tema Claro/Oscuro):
  - **Torre Central `TORRE AC-01`** con barras de energía de tokens y anillos giroscópicos + **7 estaciones físicas únicas** (`Leer`, `Buscar`, `Planificar`, `Escribir`, `Ejecutar`, `Probar`, `Comunicar`) conectadas por conductos de fibra óptica.
  - **Bots 3D articulados** que se desplazan suavemente a cada estación activa (con *dwell time* de 3,5 s), **arcos naranjas 3D de delegación** entre orquestador y subagentes (`SubagentCorrelator` universal para todos los proveedores), **aprobaciones inline (`OK / Deny`)**, presets de cámara (*Iso / Cenital / Seguir*), **Pantalla completa**, ticker flotante e **Inspector** desplegable.
- **Diferencias:** visor *antes / después* (lado a lado o unificado) de cada archivo editado, sin exponer `.env` ni secretos.
- **Memoria (100 % autónoma):** aprende automáticamente de fixes verificados (`test / tsc / build / lint falló → editó → pasó`), auto-puntúa (`+1 / -1`), fusiona duplicados y archiva lo obsoleto al cerrar sesiones, y sincroniza el **Top-5 verificado** al **Brief inyectado** de tus agentes (incluyendo `~/.gemini/config/rules/agentcity-memory.md`).
- **Repetición:** reproductor de sesiones grabadas sobre el escenario **Estudio 3D** con velocidad ajustable, checkpoints y tarjeta compartible en Markdown/PNG.
- **Ajustes:** selector en vivo de **Chasis de la consola y Estudio 3D** (*Claro Cerámico* / *Oscuro Grafito*) e integraciones opcionales (**GitHub PR**, **Slack**, **OpenTelemetry**).

### Atajos de teclado
- **`⌘K` / `Ctrl + K`**: abre el **Command Deck** para saltar a cualquier vista, sesión, modo o cambiar tema/idioma.
- **`A` / `D`**: aprueba o deniega instantáneamente la solicitud activa en la Puerta de Aprobación.

---

## 📋 Referencia completa de comandos CLI

Si instalaste globalmente usa `agentcity <comando>`; desde el código fuente usa `node packages/cli/dist/bin.js <comando>`.

| Categoría / Comando | Qué hace |
|---|---|
| **Inicio y estado** | |
| `agentcity init` | Detecta **Claude Code, Cursor, Antigravity, Gemini CLI y Codex**, crea backup automático e instala hooks + MCP |
| `agentcity start [--port N] [--open] [--daemon]` | Arranca el motor local (`127.0.0.1:4317`); con `--daemon` corre en segundo plano sin ventana |
| `agentcity stop` | Detiene limpiamente el motor en segundo plano |
| `agentcity autostart on\|off\|status` | Activa o desactiva el auto-arranque silencioso al iniciar sesión (Windows VBS, macOS LaunchAgent, Linux systemd) |
| `agentcity status` | Muestra salud del motor, lista de sesiones (en vivo y terminadas) y aprobaciones pendientes |
| `agentcity tui [--demo]` | Interfaz en vivo **en la terminal**: agentes, modelos, tokens y ahorro |
| `agentcity uninstall` | Restaura tus archivos originales desde el backup y elimina solo las entradas de AgentCity |
| **Orquestación de modelos y presupuesto** | |
| `agentcity models on` | Activa `opusplan` en Claude Code **y** reglas 3-tier en **Antigravity, Cursor, Gemini CLI y Codex** |
| `agentcity models on --team` | Activa equipo de subagentes en Claude Code (Opus → Sonnet → Haiku) + reglas multimodelo |
| `agentcity models off` | Desactiva la orquestación y restaura tu modelo/configuración anterior |
| `agentcity models status` | Muestra el modo activo y la matriz 3-tier configurada por proveedor |
| `agentcity budget <tokens>` | Fija presupuesto por sesión (ej. `500k`, `1.5M`): avisa al 80 % y frena al 100 % |
| `agentcity budget off` · `status` | Quita el presupuesto o consulta el límite actual |
| **Control, políticas y aprobaciones** | |
| `agentcity policy list` | Lista las políticas activas |
| `agentcity policy add --decision allow\|deny\|ask [--action re] [--category c] [--target re] [--description d]` | Crea una regla de control bloqueante |
| `agentcity policy rm <id>` | Elimina una política |
| `agentcity approve <id>` · `deny <id> [--reason r]` | Aprueba o deniega una solicitud pendiente desde la terminal |
| `agentcity start --mobile [--mobile-port N]` | Genera un QR para aprobar desde el móvil en tu red local |
| `agentcity slack setup --channel C… --approver U…` · `status` · `off` | Aprobaciones desde Slack (Socket Mode) |
| **Memoria verificada y equipo** | |
| `agentcity memory list` · `search <q>` | Lista o busca lecciones verificadas por tests |
| `agentcity memory add <texto> --evidence <e> [--project p] [--tag t]` | Guarda una lección manualmente (exige evidencia de tests) |
| `agentcity memory edit <id> [--text t] [--tags a,b] [--project p]` · `rm <id> [--yes]` | Edita o borra una lección (la evidencia nunca se altera) |
| `agentcity memory share <id> [--dir repo]` · `pull [--dir repo] [--yes]` | Comparte e importa memoria de equipo vía git (`.agentcity/team-lessons.jsonl`) |
| `agentcity start --team [--team-name N] [--team-port P]` | Comparte actividad resumida en tu red local |
| `agentcity team add <enlace>` · `list` · `rm <nombre>` | Gestiona compañeros conectados en la ciudad de equipo |
| `agentcity sync join <url> --token <t>` · `status` · `leave` | Conecta con un servidor de equipo autohospedado (SSO) |
| `agentcity server start` | Arranca el servidor de equipo autohospedado |
| **Auditoría, integraciones y paquetes** | |
| `agentcity audit export [--from d] [--to d] [--session id] [--format json\|jsonl\|csv] [--out f]` · `verify` | Exporta o verifica el registro de auditoría encadenado con hash |
| `agentcity integrations list` · `enable <github\|slack\|otel> --target <x>` · `disable <id>` | Gestiona integraciones opcionales (todas apagadas por defecto) |
| `agentcity share github <sesión> --pr <n>` | Publica la tarjeta de sesión en un PR de GitHub |
| `agentcity export otel <sesión> [--endpoint url]` | Exporta la sesión como trazas OpenTelemetry (OTLP) |
| `agentcity spec check <eventos.jsonl\|->` · `spec schema` | Valida eventos contra el JSON Schema oficial |
| `agentcity pack search [q]` · `install <id\|archivo\|url> [--yes]` · `list` · `remove <id>` | Instala paquetes de políticas (ej. `git-cuidadoso`) |

---

## ⚙️ Variables de entorno

| Variable | Por defecto | Para qué sirve |
|---|---|---|
| `AGENTCITY_PORT` | `4317` | Puerto del motor local y la consola web |
| `AGENTCITY_HOME` | `~/.agentcity` | Carpeta de datos locales (`memory.db`, `replays/`, `config.json`, `backups/`) |
| `AGENTCITY_LOOP_GUARD` | `1` | Pon `0` para desactivar el detector de bucles |
| `AGENTCITY_PROXY_PORT` | `4318` | Puerto del proxy HTTP multimodelo |
| `AGENTCITY_PROXY_ROUTE` | `off` | Modo del router activo: `off` \| `budget` \| `auto` \| `orchestrate` |
| `AGENTCITY_PROXY_BUDGET` | *(sin límite)* | Presupuesto de tokens por sesión para degradación automática al 80 % |
| `AGENTCITY_SOURCE` | `mcp` | Identidad del cliente en el servidor MCP (ej. `antigravity`) |
| `AGENTCITY_MODEL` | *(vacío)* | Modelo por defecto reportado por el servidor MCP (ej. `gemini-4-neon`) |

---

## 🧠 Memoria verificada, máquina del tiempo y equipo

```mermaid
flowchart LR
    F[❌ Un test falla] --> C[🔧 Cambian archivos]
    C --> P{🧪 ¿Pasa el test?}
    P -- No --> D[🗑️ No se aprende nada]
    P -- Sí --> Q[💡 El motor propone una lección]
    Q --> A[✅ La acepta el agente o tú]
    A --> M[(memory.db)]
    M --> R[🔁 Resumen al abrir sesión]
    R --> S[📈 Sube o baja según los tests]
```

- **Memoria verificada:** solo se guardan lecciones respaldadas por una ejecución de tests aprobada (`~/.agentcity/memory.db`). Se comparten entre Claude Code, Antigravity, Cursor, Gemini CLI y Codex vía MCP, y con tu equipo vía git (`agentcity memory share` / `pull`).
- **Máquina del tiempo (Diferencias, Rebobinar y Bifurcar):** antes de cada escritura el motor captura instantáneas locales (excluyendo `.env`, secretos, binarios y symlinks) para ver diffs, **rebobinar** a un checkpoint en pausa o **bifurcar** en un `git worktree` (`agentcity/fork-*`).
- **Detector de bucles:** tras 3 fallos seguidos del mismo comando o 4 lecturas idénticas sin cambios, frena la repetición y avisa al agente.

---

## ✅ Cómo verificar que todo funciona

1. **Arranca el motor:**
   ```bash
   agentcity start
   ```
2. **Comprueba salud y orquestación en otra terminal:**
   ```bash
   agentcity status
   agentcity models status
   ```
   Debes ver `Motor OK en http://127.0.0.1:4317` y la matriz 3-tier de **Anthropic**, **OpenAI** y **Google**.
3. **Haz una acción real en cualquiera de tus agentes** (Claude Code, Antigravity, Cursor o Gemini CLI):
   - Abre **http://127.0.0.1:4317** y verás aparecer la sesión en vivo en **Sesiones** con su logo de proveedor e insignia de modelo.
   - En **Claude Code** y **Antigravity** (y cualquier cliente vía Proxy `:4318`), los bloques **`TOKENS SESIÓN`** y **`AHORRO VS OPUS / PRO / FRONTIER`** se llenarán automáticamente con tu consumo real.
   - Pulsa **`Ctrl + K`** para probar el Command Deck y cambia entre **Claro Cerámico** y **Oscuro Grafito** abajo a la izquierda.

---

## 🛡️ Principios (no negociables)

| | Principio | En la práctica |
|:-:|---|---|
| 🏠 | **Local primero** | Todo vive en `~/.agentcity/`. Nada sale de tu PC salvo que actives la sincronización. |
| ⚖️ | **Neutral entre proveedores** | Anthropic, OpenAI y Google son ciudadanos de primera clase. |
| 📜 | **La spec es el contrato** | Todo habla el [Agent Activity Protocol](docs/spec/eventos.md) (`v0.1`). |
| 🛑 | **Control real** | Una política bloquea al agente de verdad desde el hook `PreToolUse`. |
| ✅ | **Solo lo verificado** | Una lección se guarda únicamente si pasó pruebas. |
| 🧯 | **Nunca romper tu agente** | Si AgentCity está apagado o falla, los hooks salen en <50 ms sin error visible. |
| 🔐 | **Secretos fuera** | Tokens, claves y `.env` se filtran antes de guardar o mostrar cualquier evento. |

---

## 🏗️ Arquitectura del monorepo

```mermaid
flowchart TB
    subgraph Agentes
      CC[Claude Code] & AG[Antigravity] & CU[Cursor] & CX[Codex] & GE[Gemini CLI] & PX[Proxy :4318] & SDK[SDK]
    end
    SPEC[[📜 spec<br/>tipos + zod]]
    Agentes --> AD[adapters/* + hooks]
    AD -- eventos v0.1 --> EN[⚙️ engine :4317<br/>WebSocket · políticas · SQLite · tokens · replays]
    MCP[mcp-server] --> EN
    CLI[cli] --> EN
    EN --> UC[ui-core<br/>estado · tarifas multimodelo]
    UC --> C3[🏘️ world-retro<br/>Monitor de Campo CH-01]
    UC --> U2[🗺️ ui-2d<br/>Consola AC-01 · React Flow · Recharts · Radix UI · TUI Ink]
    C3 & U2 --> WEB[apps/web · Next.js export]
    SPEC -.-> AD & EN & UC
```

<details>
<summary><b>📁 Ver estructura de carpetas</b></summary>

```
packages/
  spec/          tipos y validación (zod) de la especificación de eventos — fuente de verdad
  engine/        hub WebSocket, políticas, memoria (SQLite), tokens universales (Claude + Antigravity + Proxy),
                 repeticiones, instantáneas, máquina del tiempo (rewind/fork) e integraciones opt-in
  adapters/      claude-code · cursor · codex · gemini · proxy (OpenAI/Anthropic/Gemini + Router 3-tier) · sdk · langgraph · python
  server/        servidor de equipo autohospedado (SSO por OIDC, tokens de dispositivo, hub)
  mcp-server/    herramientas MCP (consultar_memoria, recordar, aceptar_propuesta, pedir_aprobacion, reportar_paso, reportar_plan)
  cli/           init | start | status | tui | models | budget | memory | policy | team | sync | audit | pack | uninstall + antigravity-hook
  ui-core/       estado compartido, clasificación multimodelo y cálculo de ahorro por proveedor
  world-retro/   pueblo retro en canvas 2D integrado en el Monitor de Campo CH-01
  ui-2d/         Consola AC-01 (Radix UI, React Flow, Recharts, NumberFlow, Motion, cmdk, Sonner) y TUI (Ink)
apps/
  web/           Next.js 15 (export estático) que sirve world-retro y ui-2d; empaquetado en packages/cli/web
  docs/          sitio de documentación
  desktop/       app de escritorio (Tauri)
  vscode/        extensión de VS Code
```

</details>

---

## 🧑‍💻 Desarrollo

```bash
pnpm install
pnpm dev            # engine + web en modo desarrollo
pnpm test           # vitest en todos los paquetes
pnpm test:contract  # tests de contrato de adaptadores contra la spec
pnpm lint && pnpm typecheck
pnpm build          # compila todos los paquetes, web y sincroniza packages/cli/web
pnpm docs           # sitio de documentación
```

Convenciones: código en inglés, UI en **es/en**, Conventional Commits, un PR por funcionalidad con tests.

<div align="center">

---

**Para que tus agentes gasten lo justo, y puedas verlo.**

Licencia [MIT](LICENSE) · 🏙️ AgentCity AC-01

</div>
