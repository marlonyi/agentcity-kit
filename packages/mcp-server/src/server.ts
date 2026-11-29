import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import {
  createEvent, categorize, engineUrl, newId, redactDeep, STEP_CATEGORIES, STEP_STATUSES, PLAN_STATES, APPROVAL_TIMEOUT_MS,
  type AgentEvent, type Lesson, type LessonInput, type NewEvent, type PreToolRequest, type PreToolResponse,
} from '@agentcity/spec';

export const VERSION = '0.1.0';

export type ServerOptions = {
  /** Engine base URL. Default engineUrl(). */
  url?: string;
  /** Origin tool name. Default env AGENTCITY_SOURCE or 'mcp'. */
  source?: string;
  /** Session id. Default env AGENTCITY_SESSION_ID or generated. */
  sessionId?: string;
  agentId?: string;
  project?: string;
  /** Timeout for normal requests (ms). Default 2000. */
  requestTimeoutMs?: number;
  /** Max wait for a human approval (ms). Default APPROVAL_TIMEOUT_MS + 5s. */
  approvalTimeoutMs?: number;
  fetch?: typeof fetch;
};

type Identity = { tool: string; sessionId: string; agentId: string; project?: string };

const text = (s: string, isError = false): CallToolResult => ({ content: [{ type: 'text', text: s }], ...(isError ? { isError: true } : {}) });
const jsonResult = (o: unknown): CallToolResult => text(JSON.stringify(o, null, 2));
const unreachable = (base: string) =>
  text(`AgentCity engine unreachable at ${base}. Start it with "agentcity start". / El motor de AgentCity no responde; inícialo con "agentcity start".`, true);

export function createServer(opts: ServerOptions = {}): { server: McpServer; identity: Identity } {
  const base = (opts.url ?? process.env.AGENTCITY_URL ?? engineUrl()).replace(/\/$/, '');
  const doFetch = opts.fetch ?? globalThis.fetch;
  const reqTimeout = opts.requestTimeoutMs ?? 2000;
  const approvalTimeout = opts.approvalTimeoutMs ?? APPROVAL_TIMEOUT_MS + 5000;
  const project = opts.project ?? process.env.AGENTCITY_PROJECT;
  const id: Identity = {
    tool: opts.source ?? process.env.AGENTCITY_SOURCE ?? 'mcp',
    sessionId: opts.sessionId ?? process.env.AGENTCITY_SESSION_ID ?? newId(),
    agentId: opts.agentId ?? process.env.AGENTCITY_AGENT_ID ?? 'main',
    ...(project ? { project } : {}),
  };

  async function call(path: string, init: RequestInit, timeoutMs = reqTimeout): Promise<{ status: number; body: unknown } | undefined> {
    try {
      const res = await doFetch(base + path, { ...init, headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
      let body: unknown = undefined;
      try { body = await res.json(); } catch { /* non-JSON body */ }
      return { status: res.status, body };
    } catch {
      return undefined;
    }
  }

  function event(kind: string, extra: Record<string, unknown> = {}, proj?: string): AgentEvent {
    const p = proj ?? id.project;
    return createEvent({
      kind,
      source: { tool: id.tool },
      session: { id: id.sessionId, ...(p ? { project: p } : {}) },
      agent: { id: id.agentId },
      ...extra,
    } as NewEvent);
  }

  const postEvents = (evs: AgentEvent[]) => call('/events', { method: 'POST', body: JSON.stringify(evs) });

  const server = new McpServer({ name: 'agentcity', version: VERSION });
  // Deliberately no tool edits or deletes lessons (PATCH/DELETE /lessons/:id): memory belongs to the user. An agent that
  // could erase or rewrite lessons could hide its own mistakes or poison what other AIs learn. Only people edit or delete,
  // from the UI or the CLI (`agentcity memory edit|rm`). Keep this list read/append only; the test pins it.

  server.registerTool('consultar_memoria', {
    description:
      'Search AgentCity shared memory for verified lessons learned (by any AI) relevant to the current task. Call before starting non-trivial work. ' +
      '/ Busca en la memoria compartida de AgentCity lecciones verificadas (de cualquier IA) relevantes para la tarea. Úsala antes de empezar trabajo no trivial.',
    inputSchema: {
      query: z.string().min(1).describe('What you are about to do / Lo que vas a hacer'),
      project: z.string().optional().describe('Project name to scope the search / Proyecto para acotar la búsqueda'),
    },
  }, async ({ query, project: p }) => {
    const qs = new URLSearchParams({ q: query });
    const proj = p ?? id.project;
    if (proj) qs.set('project', proj);
    const r = await call(`/lessons?${qs}`, { method: 'GET' });
    if (!r) return unreachable(base);
    if (r.status >= 400 || !Array.isArray(r.body)) return text(`Engine error ${r.status}: ${JSON.stringify(r.body)}`, true);
    const lessons = redactDeep(r.body as Lesson[]);
    if (lessons[0]) void postEvents([event('lesson.recall', { lesson: { id: lessons[0].id, text: lessons[0].text, score: lessons[0].score } }, proj)]);
    if (lessons.length === 0) return text('No lessons found. / No se encontraron lecciones.');
    return jsonResult(lessons.map((l) => ({ id: l.id, text: l.text, tags: l.tags, score: l.score, evidence: l.evidence, source: l.source.tool })));
  });

  server.registerTool('recordar', {
    description:
      'Save a lesson to AgentCity shared memory. ONLY verified lessons are stored: the fix must have passed tests, `verified` must be true and `evidence` must describe the passing test run (command + result). Unverified lessons are rejected. ' +
      '/ Guarda una lección en la memoria compartida. SOLO se guardan lecciones verificadas: la corrección debe haber pasado pruebas, `verified` debe ser true y `evidence` debe describir la ejecución de pruebas exitosa (comando + resultado). Las no verificadas se rechazan.',
    inputSchema: {
      text: z.string().min(1).describe('The lesson, short and actionable / La lección, breve y accionable'),
      evidence: z.string().min(1).describe('Passing test run: command + result / Prueba que pasó: comando + resultado'),
      verified: z.boolean().describe('Must be true: tests passed / Debe ser true: las pruebas pasaron'),
      tags: z.array(z.string()).optional(),
      project: z.string().optional(),
    },
  }, async ({ text: t, evidence, verified, tags, project: p }) => {
    if (verified !== true) {
      return text('Rejected: only lessons verified by passing tests are stored. Run the tests, then call again with verified=true and the evidence. ' +
        '/ Rechazada: solo se guardan lecciones verificadas por pruebas. Ejecuta las pruebas y vuelve a llamar con verified=true y la evidencia.', true);
    }
    const proj = p ?? id.project;
    const input: LessonInput = redactDeep({
      text: t, evidence, verified, ...(tags ? { tags } : {}), ...(proj ? { project: proj } : {}),
      source: { tool: id.tool, sessionId: id.sessionId, agentId: id.agentId },
    });
    const r = await call('/lessons', { method: 'POST', body: JSON.stringify(input) });
    if (!r) return unreachable(base);
    const body = r.body as Partial<Lesson> & { error?: string } | undefined;
    if (r.status >= 400 || !body || body.error || !body.id) return text(`Lesson rejected by engine: ${body?.error ?? r.status} / Lección rechazada por el motor`, true);
    void postEvents([event('lesson.write', { lesson: { id: body.id, text: body.text ?? t, evidence, ...(body.score !== undefined ? { score: body.score } : {}) } }, proj)]);
    return text(`Saved lesson ${body.id}. / Lección guardada ${body.id}.`);
  });

  server.registerTool('pedir_aprobacion', {
    description:
      'Ask the human (via AgentCity policies / approval gate) for permission before a risky action. Returns "allow" or "deny"; respect the answer. ' +
      '/ Pide permiso al humano (políticas / puerta de aprobación de AgentCity) antes de una acción riesgosa. Devuelve "allow" o "deny"; respeta la respuesta.',
    inputSchema: {
      action: z.string().min(1).describe('Tool or action name, e.g. Bash / Herramienta o acción'),
      target: z.string().min(1).describe('File, command or URL affected / Archivo, comando o URL'),
      reason: z.string().optional().describe('Why it is needed / Por qué es necesario'),
    },
  }, async ({ action, target, reason }) => {
    const ev = event('approval.request', {
      step: { action, category: categorize(action), target },
      approval: { requestId: newId(), ...(reason ? { reason } : {}) },
    });
    const req: PreToolRequest = { event: ev, requireHuman: true };
    const r = await call('/hooks/pre-tool', { method: 'POST', body: JSON.stringify(req) }, approvalTimeout);
    if (!r) return text(`deny: AgentCity no recibió decisión / AgentCity received no decision (engine unreachable at ${base}). Do NOT perform this action.`, true);
    const body = r.body as PreToolResponse | undefined;
    if (r.status >= 400 || !body || (body.decision !== 'allow' && body.decision !== 'deny')) return text(`deny: AgentCity no recibió decisión / AgentCity received no decision (engine ${r.status}). Do NOT perform this action.`, true);
    return text(body.reason ? `${body.decision}: ${body.reason}` : body.decision);
  });

  server.registerTool('reportar_paso', {
    description:
      'Report a step you are doing or just did so it shows in AgentCity (city, 2D view, timeline). ' +
      '/ Reporta un paso que haces o acabas de hacer para que aparezca en AgentCity (ciudad, vista 2D, línea de tiempo).',
    inputSchema: {
      action: z.string().min(1).describe('Action name, e.g. Edit, Bash / Nombre de la acción'),
      category: z.enum(STEP_CATEGORIES).optional(),
      target: z.string().optional(),
      status: z.enum(STEP_STATUSES).optional().describe('Omit for a started step; set when finished / Omite si empieza; indica al terminar'),
      summary: z.string().optional(),
    },
  }, async ({ action, category, target, status, summary }) => {
    const ev = event(status ? 'step.end' : 'step.start', {
      step: { action, category: category ?? categorize(action), ...(target ? { target } : {}), ...(status ? { status } : {}), ...(summary ? { summary } : {}) },
    });
    const r = await postEvents([ev]);
    if (!r) return unreachable(base);
    if (r.status >= 400) return text(`Engine error ${r.status} / Error del motor`, true);
    return text('ok');
  });

  server.registerTool('reportar_plan', {
    description:
      'Publish or update your plan as a tree of nodes so the human can follow and prune it in AgentCity. ' +
      '/ Publica o actualiza tu plan como árbol de nodos para que el humano lo siga y lo pode en AgentCity.',
    inputSchema: {
      nodes: z.array(z.object({
        id: z.string(),
        parentId: z.string().optional(),
        label: z.string(),
        state: z.enum(PLAN_STATES),
        confidence: z.number().min(0).max(1).optional(),
        reversible: z.boolean().optional(),
      })).min(1),
    },
  }, async ({ nodes }) => {
    const r = await postEvents([event('plan.update', { plan: { nodes } })]);
    if (!r) return unreachable(base);
    if (r.status >= 400) return text(`Engine error ${r.status} / Error del motor`, true);
    return text(`ok (${nodes.length} nodes)`);
  });

  return { server, identity: id };
}
