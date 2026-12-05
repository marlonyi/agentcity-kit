# @agent-city/sdk

SDK para agentes propios (`createAgentCity`), exportador OpenTelemetry y el **Director**
(módulo Orquestar / Equipo).

## Director: reparte tareas entre especialistas por costo y calidad

Neutral entre proveedores: cada especialista trae su propio `run` (cualquier modelo, API o
herramienta). El Director no llama a ningún proveedor; solo enruta, emite eventos AgentCity
(`plan.update`, `handoff`, `step.start/end` con `costUsd`, `metric`) y respeta presupuesto,
aprobaciones y memoria verificada.

```ts
import { createAgentCity, createDirector, type Specialist } from '@agent-city/sdk';

const agentcity = createAgentCity({ tool: 'my-team', agentId: 'director' });

// Especialistas falsos: sin llamadas de red.
const researcher: Specialist = {
  id: 'res', role: 'researcher', model: 'small-model', costPer1kTokensUsd: 0.1, quality: 0.6,
  skills: ['search'], run: async (task) => ({ ok: true, summary: `notes for ${task.label}`, tokens: 800 }),
};
const coder: Specialist = {
  id: 'dev', role: 'coder', model: 'big-model', costPer1kTokensUsd: 1.5, quality: 0.9,
  skills: ['code'], run: async (_task, ctx) => ({ ok: true, summary: `used ${ctx.lessons.length} lessons` }),
};
const tester: Specialist = {
  id: 'qa', role: 'tester', model: 'mid-model', costPer1kTokensUsd: 0.4, quality: 0.8,
  skills: ['test'],
  run: async () => ({ ok: true, verifiedLesson: { text: 'run vitest with --run in CI', evidence: 'pnpm test: 12 passed' } }),
};

const director = createDirector({ agentcity, specialists: [researcher, coder, tester], budgetUsd: 5, maxParallel: 2 });
const { results, costUsd, pruned, failed } = await director.run('Add login', [
  { id: 'research', label: 'Research auth libs', needs: ['search'] },
  { id: 'impl', label: 'Implement login', needs: ['code'], dependsOn: ['research'], estimatedTokens: 2000, minQuality: 0.8 },
  { id: 'test', label: 'Test login', needs: ['test'], dependsOn: ['impl'], requiresApproval: true },
]);
```

- **Router por defecto:** cubre `needs` y `minQuality`, menor costo estimado; empates por calidad. Configurable con `router`.
- **Presupuesto:** si una tarea excede lo restante queda `pruned` (y sus dependientes también).
- **Aprobación:** `requiresApproval` llama a `requestApproval`; `deny` => `pruned`.
- **Memoria:** `lesson.recall(label)` antes de cada tarea (en `ctx.lessons`); `verifiedLesson` se guarda con `lesson.write`.
- **Fallback:** si falla, reintenta con el siguiente especialista de mayor calidad (`fallback: false` lo desactiva).
- **Control:** `director.prune(taskId)` y `director.cancel()`.
- Dependencias en ciclo lanzan `DependencyCycleError`.
