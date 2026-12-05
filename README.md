<div align="center">

<img src="docs/assets/hero.svg" alt="AgentCity" width="100%"/>

<a href="#-inicio-rápido"><img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=20&pause=900&color=C084FC&center=true&vCenter=true&width=640&lines=Tus+agentes+de+Claude+Code+gastando+menos+tokens;Ver+%E2%86%92+Medir+%E2%86%92+Frenar+el+desperdicio;Local+primero.+Open+core+(MIT)" alt="Ver, controlar, aprender"/></a>

![Node](https://img.shields.io/badge/Node-22.13%2B-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-estricto-3178C6?logo=typescript&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-workspaces-F69220?logo=pnpm&logoColor=white)
![Licencia](https://img.shields.io/badge/licencia-MIT-c084fc)
![Local](https://img.shields.io/badge/datos-100%25%20locales-22c55e)
![Spec](https://img.shields.io/badge/spec%20de%20eventos-v0.1-f472b6)
![Protocolo](https://img.shields.io/badge/protocolo%20engine-v0.6-7dd3fc)

</div>

---

## 💰 En una frase

**AgentCity hace que tus agentes de Claude Code gasten menos tokens:** usa el modelo justo para cada fase
(Opus planifica, Sonnet ejecuta), frena los bucles y los excesos, y te muestra en vivo qué hace cada agente y
cuánto cuesta. Todo local.

```bash
agentcity models on      # opusplan: −36 % medido frente a solo Opus, mismo resultado
agentcity budget 500k    # el agente se detiene y resume al llegar al límite
agentcity tui            # tokens por agente y modelo, y ahorro, en vivo en tu terminal
```

| Medido en este repo | Coste | Calidad |
|---|---|---|
| Solo Opus | $0,99 | tests 14/14 |
| **`opusplan` (`models on`)** | **$0,63 (−36 %)** | tests 14/14 |
| Opus orquestando subagentes (`--team`) | $0,98 | tests 14/14 |

Detalle y método en [Gastar menos tokens](apps/docs/src/tokens.md).

---

## 🧭 ¿Qué es AgentCity? (en 30 segundos)

Los agentes de código (Claude Code, Cursor, Codex, Gemini CLI…) hacen decenas de cosas por minuto: leen archivos, ejecutan comandos, editan código. **Casi nunca ves qué están haciendo, no puedes frenarlos a tiempo y no aprenden de sus errores.**

AgentCity es una **sala de control local** que se conecta a cualquiera de ellos y te da tres superpoderes:

<table>
<tr>
<td width="33%" align="center">

### 👀 Ver
Cada agente es un **avatar** que camina por un **pueblo retro de 4 tonos** (casas por tarea, fila de aprobación, cuadro de diálogo, día/noche), o por un **mapa 2D** con línea de tiempo narrativa, o en la **terminal (TUI)**.

</td>
<td width="33%" align="center">

### 🕹️ Controlar
**Aprueba, pausa, poda, rebobina o bifurca.** Las políticas bloquean *de verdad*: un `rm -rf` espera tu permiso. Y con la **máquina del tiempo** vuelves a cualquier punto. También **desde el móvil** (QR) o **desde Slack**.

</td>
<td width="33%" align="center">

### 🧠 Aprender
Solo se guardan lecciones **verificadas por pruebas**, con origen y evidencia, y se **comparten entre IAs** vía MCP y **con tu equipo** vía git, sin nube.

</td>
</tr>
</table>

---

## ⚡ Cómo funciona

<img src="docs/assets/flujo.svg" alt="Agente → Adaptador → Engine → Interfaz, con puerta de aprobación" width="100%"/>

1. **El agente trabaja** como siempre (no cambias tu flujo).
2. **El adaptador** (un hook) traduce cada acción a un evento estándar, **elimina secretos** y sale en menos de 50 ms. Si AgentCity no está corriendo, el agente ni lo nota.
3. **El engine** local recibe el evento, aplica tus **políticas**, consulta la **memoria** y lo guarda para **repetición**.
4. **La interfaz** lo muestra en vivo y te deja decidir.

```mermaid
sequenceDiagram
    autonumber
    participant A as 🤖 Agente
    participant H as 🪝 Hook
    participant E as ⚙️ Engine
    participant T as 🧑 Tú (UI)
    A->>H: PreToolUse: Bash "rm -rf build/"
    H->>E: approval.request (sin secretos)
    E->>T: ✋ ¿Permitir?
    T-->>E: ✅ allow
    E-->>H: approval.result
    H-->>A: continúa
    A->>H: PostToolUse (ok)
    H->>E: step.end → línea de tiempo + pueblo
```

---

## 🧠 El ciclo de aprendizaje verificado

```mermaid
flowchart LR
    F[❌ El agente falla] --> C[🔧 Se corrige]
    C --> P{🧪 ¿Pasan las pruebas?}
    P -- No --> D[🗑️ Se descarta]
    P -- Sí --> L[📚 lesson.write<br/>origen · evidencia · puntuación]
    L --> M[(memory.db)]
    M --> R[🔁 lesson.recall<br/>en la próxima sesión]
    R --> O[🤝 Otras IAs vía MCP]
    style P fill:#f59e0b,color:#000
    style L fill:#22c55e,color:#000
    style D fill:#ef4444,color:#fff
```

> **Principio:** *solo se aprende lo verificado.* Nada de “memorias” inventadas.

### 👥 Memoria de equipo, sin nube

Comparte una lección verificada con tu equipo y viaja con el propio repositorio:

```bash
agentcity memory share <id>   # la escribe en .agentcity/team-lessons.jsonl (sin secretos ni ids personales)
git add .agentcity/team-lessons.jsonl && git commit -m "docs: lección de equipo"
agentcity memory pull         # tus compañeros la importan: se muestran todas y se pide confirmación
```

- Una lección por línea y ordenadas: en el PR se revisa **exactamente** qué se comparte.
- Lo que llega del repositorio se trata como dato no confiable: se valida, se filtran secretos, se muestra antes de importar y queda marcado con origen `team`.
- Sin servidores, cuentas ni costes: usa el git que tu equipo ya tiene.

### 🧩 Marketplace: políticas y temas

```bash
agentcity pack search                  # catálogo oficial, sin internet
agentcity pack install git-cuidadoso   # pide permiso antes de push --force, reset --hard…
agentcity pack install desierto        # nuevo tema para el pueblo (Ajustes → Apariencia)
```

Los paquetes de políticas **solo pueden endurecer** (`deny` o `ask`) y se evalúan **después** de tus políticas con
condiciones (pero antes del «permitir todo» final): un paquete de terceros nunca puede abrir lo que tú bloqueas. Se muestra todo antes de instalar y el catálogo se verifica con `sha256`.

### 🏢 Servidor de equipo autohospedado (SSO)

Para ver al equipo **desde cualquier sitio**: un servidor que instalas tú (Docker + HTTPS con Caddy), con entrada por
la cuenta de la empresa (OIDC: Google Workspace, Okta, Entra ID, Keycloak…). Nada pasa por servidores de AgentCity.

```bash
docker build -f packages/server/Dockerfile -t agentcity-server .   # y docker-compose.example.yml
AGENTCITY_SYNC_TOKEN=acs_… agentcity sync join https://agentcity.tu-empresa.com
```

Se comparte lo mismo que en la ciudad de equipo (nunca comandos, rutas ni contenido); el servidor no guarda eventos en
disco, cada persona aparece con su identidad SSO y revocar un dispositivo lo corta al momento. Ver
[docs: Servidor de equipo](apps/docs/src/servidor.md).

### 🏙️ Ciudad de equipo, en tu red local

Ve en tu ciudad a los agentes de tus compañeros mientras trabajan, como avatares con su nombre (`ana · coder`):

```bash
agentcity start --team --team-name ana      # Ana comparte; la terminal muestra su línea de invitación
agentcity team add "http://192.168.1.5:…"   # Beto pega esa línea y reinicia agentcity start
```

- Solo viaja **qué tipo de paso** hace cada agente, con qué herramienta y en qué proyecto. **Nunca** comandos, rutas, contenido, planes ni lecciones.
- Lo que llega de un compañero se ve pero **no se guarda**, no entra en tu auditoría y no se puede controlar desde tu PC (solo lectura).
- Desactivado por defecto, con token por arranque y para la **misma red** (oficina o casa). HTTP sin cifrar: solo redes de confianza.

---

## ⏪ Máquina del tiempo: diferencias, rebobinar y bifurcar

Antes de cada escritura, el engine toma una **instantánea** del archivo y otra al terminar. Así cada paso se vuelve un **checkpoint**.

```mermaid
gitGraph
    commit id: "Read src/cart.ts"
    commit id: "📸 antes de Edit cart.ts"
    commit id: "Edit cart.ts"
    commit id: "❌ pnpm test falla"
    branch agentcity/fork-a1b2
    checkout agentcity/fork-a1b2
    commit id: "🔀 fork: probar otra idea"
    checkout main
    commit id: "⏪ rewind al checkpoint"
```

| Acción | Qué pasa |
|---|---|
| 🔍 **Diferencias** | Ves el *antes / después* de cada archivo que tocó el agente |
| ⏪ **Rebobinar** | Con la sesión en pausa, los archivos vuelven exactamente al checkpoint elegido |
| 🔀 **Bifurcar** | Crea un `git worktree` en la rama `agentcity/fork-*` desde ese punto; tu árbol original no se toca |

🔐 Nunca se capturan `.env`, claves, binarios, archivos grandes ni rutas fuera del proyecto (los symlinks no se siguen).

---

## 🎼 Orquestar: un equipo de agentes con presupuesto

El SDK incluye un **Director** que reparte tareas entre especialistas (`researcher`, `coder`, `tester`…) eligiendo por **costo y calidad**, respeta un **presupuesto**, pide **aprobaciones** y usa la **memoria verificada**. No llama a ningún proveedor: cada especialista trae su propio modelo. Ver [`packages/adapters/sdk`](packages/adapters/sdk/README.md).

```mermaid
flowchart LR
    D((🎩 Director)) -- barato y rápido --> R[🔎 researcher]
    D -- alta calidad --> C[💻 coder]
    D -- verifica --> T[🧪 tester]
    T -- lección verificada --> M[(🧠 memoria)]
    D -. presupuesto · aprobaciones .-> E[⚙️ engine]
```

---

## 🚀 Inicio rápido

```bash
npx @agent-city/cli init     # detecta tus agentes, hace backup y conecta los hooks
npx @agent-city/cli start    # engine local en http://127.0.0.1:4317 + interfaz web
```

Requisito: Node 22.13 o superior. Con `npm install -g @agent-city/cli` el comando queda como `agentcity`.

| Comando | Qué hace |
|---|---|
| **Empezar** | |
| `agentcity init` | Detecta tus agentes, **respalda** su configuración y conecta los hooks y el MCP de memoria |
| `agentcity start [--port N] [--open]` | Arranca el motor local (`127.0.0.1:4317`) y la interfaz web |
| `agentcity status` | Salud del motor, sesiones y aprobaciones pendientes |
| `agentcity tui [--demo]` | Vista en vivo **en esta terminal**: agentes, modelos, tokens y ahorro |
| `agentcity uninstall` | **Restaura** tu configuración original (hooks, MCP, modelos) |
| **Gastar menos tokens** | |
| `agentcity models on` | Claude Code usa `opusplan`: Opus planifica y Sonnet ejecuta (−36 % medido) |
| `agentcity models on --team` | Avanzado: Opus orquesta subagentes Sonnet (trabaja) y Haiku (lee) |
| `agentcity models off` · `status` | Desactiva y restaura tu modelo anterior · muestra el modo actual |
| `agentcity budget <tokens>` | Presupuesto por sesión (ej. `500k`, `1.5M`): al llegar, el agente se detiene y resume |
| `agentcity budget off` · `status` | Quita el presupuesto · muestra el actual |
| **Controlar** | |
| `agentcity policy list` | Lista las políticas |
| `agentcity policy add --decision allow\|deny\|ask [--action re] [--category c] [--target re] [--description d]` | Añade una política |
| `agentcity policy rm <id>` | Elimina una política |
| `agentcity approve <id>` · `deny <id> [--reason r]` | Decide una aprobación pendiente desde la terminal |
| `agentcity start --mobile [--mobile-port N]` | QR para aprobar desde el móvil en tu red local |
| `agentcity slack setup --channel C… --approver U…` · `status` · `off` | Aprobar o denegar desde Slack (Socket Mode) |
| **Memoria** | |
| `agentcity memory list` · `search <q>` | Lista o busca lecciones verificadas |
| `agentcity memory add <texto> --evidence <e> [--project p] [--tag t]` | Añade una lección (exige evidencia) |
| `agentcity memory edit <id> [--text t] [--tags a,b] [--project p]` · `rm <id> [--yes]` | Edita o borra (la evidencia nunca se edita) |
| `agentcity memory share <id> [--dir repo]` · `pull [--dir repo] [--yes]` | Memoria de equipo vía git |
| **Equipo** | |
| `agentcity start --team [--team-name N] [--team-port P]` | Comparte tus agentes en la red local |
| `agentcity team add <enlace>` · `list` · `rm <nombre>` | Ve los agentes de tus compañeros |
| `agentcity sync join <url> --token <t>` · `status` · `leave` | Conecta al servidor de equipo autohospedado (SSO) |
| `agentcity server start` | Arranca el servidor de equipo autohospedado |
| **Auditoría e integraciones** | |
| `agentcity audit export [--from d] [--to d] [--session id] [--format json\|jsonl\|csv] [--out f]` · `verify` | Exporta o verifica el registro de auditoría encadenado |
| `agentcity integrations list` · `enable <github\|slack\|otel> --target <x>` · `disable <id>` | Integraciones opcionales (desactivadas por defecto) |
| `agentcity share github <sesión> --pr <n>` | Publica la tarjeta de sesión en un PR |
| `agentcity export otel <sesión> [--endpoint url]` | Envía la sesión como trazas OTLP |
| `agentcity spec check <eventos.jsonl\|->` · `spec schema` | Comprueba que una herramienta emite eventos válidos |
| `agentcity pack search [q]` · `install <id\|archivo\|url> [--yes]` · `list` · `remove <id>` | Paquetes de políticas y temas |

Variables: `AGENTCITY_PORT` (puerto, 4317), `AGENTCITY_HOME` (datos, `~/.agentcity`), `AGENTCITY_LOOP_GUARD=0` (desactiva el detector de bucles).

### Ejecutar desde el código fuente

Si clonaste el repo y no instalaste el paquete, el comando es `node packages/cli/dist/bin.js`:

```bash
pnpm install && pnpm build
node packages/cli/dist/bin.js init
node packages/cli/dist/bin.js start
```

Para escribir solo `agentcity` (Git Bash, macOS o Linux):

```bash
echo 'alias agentcity="node ~/agentcity-kit/agentcity-kit/packages/cli/dist/bin.js"' >> ~/.bashrc
source ~/.bashrc
```

Después de cambiar código: `pnpm build` y reinicia el motor (`Ctrl+C` y `agentcity start`).

🎮 **Demo sin instalar nada:** abre la web con `?demo=1`.
🎬 **Repetición:** cualquier sesión se reproduce como un video; la **tarjeta de sesión** se copia en Markdown o PNG para tu PR.

---

## 🔌 Integraciones

<div align="center">

| Agente | Conexión | Estado |
|---|---|:-:|
| Claude Code | Hooks (`PreToolUse`, `PostToolUse`, `SessionStart`, `Stop`, `SubagentStop`) | ✅ |
| Cursor | Hooks + MCP | ✅ |
| Codex | Adaptador | ✅ |
| Gemini CLI | Adaptador | ✅ |
| ChatGPT / APIs OpenAI y Anthropic | Proxy compatible | ✅ |
| Agentes propios | SDK + exportador OpenTelemetry | ✅ |

</div>

Herramientas MCP incluidas: `consultar_memoria`, `recordar`, `pedir_aprobacion`, `reportar_paso`, `reportar_plan`.

**Integraciones opcionales** (solo si las activas; nunca se guarda el token):
💬 comentario en PR de GitHub · 🔔 avisos de Slack · 📈 exportación OpenTelemetry.

---

## 🛡️ Principios (no negociables)

| | Principio | En la práctica |
|:-:|---|---|
| 🏠 | **Local primero** | Todo vive en `~/.agentcity/`. Nada sale de tu PC salvo que actives la sincronización. |
| ⚖️ | **Neutral entre proveedores** | Ninguna IA es de primera o segunda clase. |
| 📜 | **La spec es el contrato** | Todo habla el [Agent Activity Protocol](docs/spec/eventos.md). |
| 🛑 | **Control real** | Una política bloquea al agente de verdad, vía la respuesta del hook. |
| ✅ | **Solo lo verificado** | Una lección se guarda solo si la corrección pasó pruebas. |
| 🧯 | **Nunca romper tu agente** | Si AgentCity falla, los hooks salen en <50 ms sin error visible. |
| 🔐 | **Secretos fuera** | Tokens, claves y `.env` se filtran antes de guardar o mostrar. |

---

## 🏗️ Arquitectura del monorepo

```mermaid
flowchart TB
    subgraph Agentes
      CC[Claude Code] & CU[Cursor] & CX[Codex] & GE[Gemini CLI] & PX[Proxy] & SDK[SDK]
    end
    SPEC[[📜 spec<br/>tipos + zod]]
    Agentes --> AD[adapters/*]
    AD -- eventos v0.1 --> EN[⚙️ engine<br/>WebSocket · políticas · SQLite · replays]
    MCP[mcp-server] --> EN
    CLI[cli] --> EN
    EN --> UC[ui-core]
    UC --> C3[🏘️ world-retro<br/>canvas 2D, 4 tonos]
    UC --> U2[🗺️ ui-2d<br/>web + TUI Ink]
    C3 & U2 --> WEB[apps/web · Next.js]
    SPEC -.-> AD & EN & UC
```

<details>
<summary><b>📁 Ver estructura de carpetas</b></summary>

```
packages/
  spec/          tipos y validación (zod) de la especificación de eventos — fuente de verdad
  engine/        hub WebSocket, políticas, memoria (SQLite), repeticiones, instantáneas,
                 máquina del tiempo (rewind/fork) e integraciones opt-in
  adapters/      claude-code · cursor · codex · gemini · proxy · sdk
  server/        servidor de equipo autohospedado (SSO por OIDC, tokens de dispositivo, hub)
  mcp-server/    herramientas MCP para memoria, aprobación y pasos
  cli/           init | start | status | memory | policy | models | uninstall
  ui-core/       estado compartido de la UI (store, suscripción, línea de tiempo)
  world-retro/   pueblo retro en canvas 2D: casas por tarea, fila de aprobación,
                 cuadro de diálogo es/en, paleta de noche, sin three.js
  ui-2d/         vista 2D web y TUI (Ink)
apps/
  web/           Next.js (export estático) que sirve world-retro y ui-2d
  docs/          sitio de documentación
```

</details>

<details>
<summary><b>📜 Ver un evento de ejemplo</b></summary>

```json
{
  "v": "0.1",
  "id": "01JD8Z3K7W5QH2M4N6P8R0T2V4",
  "ts": "2026-11-27T10:15:03-05:00",
  "source": { "tool": "claude-code" },
  "session": { "id": "s-42", "project": "mi-app" },
  "agent": { "id": "main", "role": "coder" },
  "kind": "step.end",
  "step": {
    "action": "Bash",
    "category": "test",
    "target": "pnpm test",
    "status": "ok",
    "durationMs": 4210,
    "summary": "38 tests pasaron"
  }
}
```

Tipos de evento: `session.*` · `plan.update` · `step.*` · `approval.*` · `lesson.*` · `handoff` · `metric`. Especificación completa en [docs/spec/eventos.md](docs/spec/eventos.md).

**Estándar abierto:** la especificación se publica como JSON Schema (`@agent-city/spec/schema.json`) con un kit de conformidad: `agentcity spec check eventos.jsonl` dice si una herramienta cumple el contrato (esquema, ids únicos, sin secretos, campos reservados).

</details>

---

## 🗺️ Roadmap

```mermaid
timeline
    title Fases de AgentCity
    Fase 0 · Validar ✅ : Spec de eventos v0.1 : Engine mínimo : Adaptador Claude Code : Vista 2D + puerta de aprobación
    Fase 1 · Lanzar ✅ : Ciudad 3D con avatares : Cursor : Memoria verificada : Instalación probada en Windows, macOS y Linux : Demo web
    Fase 2 · Controlar ✅ : Podar, rebobinar y bifurcar : Políticas : Codex y Gemini CLI : Repeticiones y tarjetas
    Fase 3 · Equipos ✅ : Aprobar desde el móvil : Memoria de equipo vía git : Ciudad de equipo en red local : Aprobar desde Slack
    Fase 4 · Plataforma ✅ : Auditoría encadenada ✅ : App de escritorio ✅ : VS Code ✅ : Estándar abierto (JSON Schema + conformidad) ✅ : Marketplace de políticas y temas ✅ : Servidor autohospedado con SSO ✅
```

---

## 🧑‍💻 Desarrollo

```bash
pnpm install
pnpm dev            # engine + web en modo desarrollo
pnpm test           # vitest en todos los paquetes
pnpm test:contract  # tests de contrato de adaptadores contra la spec
pnpm lint && pnpm typecheck
pnpm build
pnpm docs           # sitio de documentación
```

Convenciones: código en inglés, UI en **es/en**, Conventional Commits, un PR por funcionalidad con tests. Puerto por defecto `4317` (`AGENTCITY_PORT`).

<div align="center">

---

**Hecho para que confíes en tus agentes porque puedes verlos, no a ciegas.**

Licencia [MIT](LICENSE) · 🏙️ AgentCity

</div>
