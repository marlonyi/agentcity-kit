---
description: Muestra el alcance y los criterios de salida de una fase del roadmap y propone el siguiente paso
argument-hint: <0-4>
---

Fase solicitada: $ARGUMENTS

Roadmap de AgentCity:

- Fase 0, Validar (mes 1): especificación v0.1, engine mínimo, adaptador Claude Code,
  vista 2D con línea de tiempo y puerta de aprobación. Salida: 15 entrevistas confirman el dolor.
- Fase 1, Lanzar (meses 2 a 4): ciudad 3D, adaptador Cursor, memoria local verificada,
  `npx @agent-city/cli` en los 3 sistemas, demo web, Show HN. Salida: 2.000 usuarios activos semanales.
- Fase 2, Controlar (meses 4 a 7): podar y rebobinar, políticas, Codex y Gemini CLI,
  modo repetición, tarjetas de sesión, v1.0. Salida: retención a 4 semanas del 30 %.
- Fase 3, Equipos (meses 7 a 12): nube opcional, memoria y ciudad de equipo, aprobaciones
  por Slack y móvil, plan Team. Salida: 20 equipos pagando.
- Fase 4, Plataforma (año 2): Enterprise (SSO, auditoría, autohospedado), marketplace,
  estándar abierto, app de escritorio.

Tareas:
1. Resume el alcance de la fase pedida.
2. Revisa el repo (paquetes, tests, TODOs) y di qué está hecho y qué falta para esa fase.
3. Propón las 3 siguientes tareas más pequeñas que acerquen la fase a su criterio de salida,
   indicando qué subagente usar en cada una. No implementes nada todavía.
