# @agent-city/proxy

Proxy local (127.0.0.1:4318) compatible con OpenAI (`/v1/chat/completions`, `/v1/responses`) y Anthropic
(`/v1/messages`). Reenvía al upstream real con streaming SSE en paso directo y emite eventos al engine.

```
agentcity-proxy [--port 4318]
OPENAI_BASE_URL=http://127.0.0.1:4318/v1
ANTHROPIC_BASE_URL=http://127.0.0.1:4318
```

Upstreams: `AGENTCITY_OPENAI_UPSTREAM` / `AGENTCITY_ANTHROPIC_UPSTREAM` (por defecto las APIs oficiales).
Cabecera opcional `x-agentcity-session` para agrupar llamadas en una sesión (no se reenvía).

Eventos: `step.start`/`step.end` con `action: 'llm.call'`, `category: 'communicate'`, modelo, `durationMs`,
`costUsd` estimado (tabla aproximada) y un `step.end` por cada tool_use/tool_call de la respuesta.
Nunca se registran cabeceras ni cuerpos: solo metadatos y un resumen filtrado con `redactSecrets`.
Si el engine no responde, los eventos se descartan y el proxy sigue funcionando.
