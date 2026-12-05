# Gastar menos tokens

AgentCity reduce el gasto de tus agentes de Claude Code de cuatro formas, y te muestra el resultado en vivo.

## 1. El modelo justo: `models on`

```bash
agentcity models on        # Claude Code usa "opusplan": Opus planifica, Sonnet ejecuta
agentcity models status
agentcity models off       # restaura el modelo que tenías
```

Lo medimos con la misma tarea en copias limpias de este repo (coste que informa Claude Code):

| Configuración | Tarea mediana | Tarea grande | Calidad |
|---|---|---|---|
| Solo Opus | $0,30 | $0,99 | tests 14/14 |
| `opusplan` (Sonnet ejecuta) | — | **$0,63 (−36 %)** | tests 14/14 |
| Equipo: Opus orquesta subagentes | $0,45 (+54 %) | $0,98 (igual) | tests 14/14 |

Delegar en subagentes no ahorra en tareas normales: cada subagente arranca con 30-45k tokens de instrucciones
propias. Por eso el equipo es opcional (`agentcity models on --team`) y `opusplan` es el valor por defecto.
Son dos tareas: repite la comparación con tu propio trabajo en el panel de ahorro.

## 2. Ver lo que gasta cada agente

`agentcity tui` (o la web en `http://127.0.0.1:4317`) muestra por sesión:

- `Σ 1M tokens · Opus 870k · Sonnet 120k · Haiku 30k`: total por modelo;
- junto a cada agente, su modelo y sus tokens;
- la línea de ahorro: lo que costó frente a lo que habría costado todo con Opus.

Los tokens salen del registro local que Claude Code escribe en `~/.claude/projects/` (agente principal y
subagentes). AgentCity solo lee archivos dentro de `~/.claude` y nada sale de tu PC. El coste es una
estimación con precios públicos por millón de tokens; tu factura real depende de tu plan.

## 3. Detector de bucles

Si un comando falla 3 veces seguidas, o un archivo se lee 4 veces sin cambiar, la siguiente llamada igual se
deniega desde el hook PreToolUse con un motivo que el agente lee («cambia de enfoque»). Solo frena una vez y
después deja seguir. Desactívalo con `AGENTCITY_LOOP_GUARD=0`.

## 4. Presupuesto por sesión

```bash
agentcity budget 500k      # también 1.5M o 200000
agentcity budget status
agentcity budget off
```

Al alcanzarlo, AgentCity deniega las herramientas y pide al agente que resuma lo hecho y lo pendiente. La vista
muestra el porcentaje usado (amarillo desde el 80 %, rojo al 100 %). Las sesiones que ya estaban abiertas
cuentan solo lo que gasten desde que pusiste el presupuesto. Como el consumo se lee cada 1,5 s, una sesión
puede pasarse unos pocos miles de tokens antes de frenar.
