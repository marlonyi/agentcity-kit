import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import {
  createEvent, categorize, engineUrl, newId, redactDeep, STEP_CATEGORIES, STEP_STATUSES, PLAN_STATES, APPROVAL_TIMEOUT_MS,
  type AgentEvent, type Lesson, type LessonInput, type NewEvent, type PreToolRequest, type PreToolResponse,
} from '@agent-city/spec';

export const VERSION = '0.1.0';

export type ServerOptions = {
  /** Engine base URL. Default engineUrl(). */
  url?: string;
  /** Origin tool name. Default env AGENTCITY_SOURCE or 'mcp'. */
  source?: string;
  /** Session id. Default env AGENTCITY_SESSION_ID or generated. */
  sessionId?: string;
  agentId?: string;
  /** Optional model id reported in events. Default env AGENTCITY_MODEL. */
  model?: string;
  project?: string;
  /** Timeout for normal requests (ms). Default 2000. */
  requestTimeoutMs?: number;
  /** Max wait for a human approval (ms). Default APPROVAL_TIMEOUT_MS + 5s. */
  approvalTimeoutMs?: number;
  fetch?: typeof fetch;
};

type Identity = { tool: string; sessionId: string; agentId: string; model?: string; project?: string };

const text = (s: string, isError = false): CallToolResult => ({ content: [{ type: 'text', text: s }], ...(isError ? { isError: true } : {}) });
/** Lessons returned by consultar_memoria when no limit is given: enough to help, cheap in tokens. */
export const DEFAULT_RECALL = 5;

/** One line per lesson (score, text, tags, first line of the evidence). Far cheaper than pretty JSON. */
export function compactLessons(lessons: readonly Lesson[], limit = DEFAULT_RECALL): string {
  const cut = (v: string, n: number) => (v.length > n ? `${v.slice(0, n - 1)}…` : v);
  const lines = lessons.slice(0, limit).map((l) => {
    const tags = l.tags.length ? ` [${l.tags.join(', ')}]` : '';
    return `- (${l.score}★ ${l.source.tool}) ${cut(l.text, 300)}${tags} | proof: ${cut(l.evidence.split('\n')[0] ?? '', 100)} | id ${l.id}`;
  });
  if (lessons.length > limit) lines.push(`(+${lessons.length - limit} more; raise limit)`);
  return lines.join('\n');
}

const unreachable = (base: string) =>
  text(`AgentCity engine unreachable at ${base}. Start it with "agentcity start". / El motor de AgentCity no responde; inícialo con "agentcity start".`, true);

export function createServer(opts: ServerOptions = {}): { server: McpServer; identity: Identity } {
  const base = (opts.url ?? process.env.AGENTCITY_URL ?? engineUrl()).replace(/\/$/, '');
  const doFetch = opts.fetch ?? globalThis.fetch;
  const reqTimeout = opts.requestTimeoutMs ?? 2000;
  const approvalTimeout = opts.approvalTimeoutMs ?? APPROVAL_TIMEOUT_MS + 5000;
  // same default as the hooks (basename of cwd) so lessons and test runs of one project meet
  const project = opts.project ?? process.env.AGENTCITY_PROJECT ?? (path.basename(process.cwd()) || undefined);
  const model = opts.model ?? process.env.AGENTCITY_MODEL;
  const id: Identity = {
    tool: opts.source ?? process.env.AGENTCITY_SOURCE ?? 'mcp',
    sessionId: opts.sessionId ?? process.env.AGENTCITY_SESSION_ID ?? newId(),
    agentId: opts.agentId ?? process.env.AGENTCITY_AGENT_ID ?? 'main',
    ...(model ? { model } : {}),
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
      // channel: steps the model reports about itself; never accepted as proof of a test run
      source: { tool: id.tool, channel: 'mcp' },
      session: { id: id.sessionId, ...(p ? { project: p } : {}) },
      agent: { id: id.agentId, ...(id.model ? { model: id.model } : {}) },
      ...extra,
    } as NewEvent);
  }

  const postEvents = (evs: AgentEvent[]) => call('/events', { method: 'POST', body: JSON.stringify(evs) });

  const server = new McpServer({ name: 'agentcity', version: VERSION }, {
    // shown to the model once per session: when to use the shared memory
    instructions: 'AgentCity shared memory. Before non-trivial work call consultar_memoria with what you are about to do. ' +
      'After you fix a bug or learn something non-obvious and the tests pass, call recordar with a short lesson and the test command + result. ' +
      'After a failing test passes thanks to your fix, call aceptar_propuesta: AgentCity may have proposed a lesson from what it observed.',
  });
  // Deliberately no tool edits or deletes lessons (PATCH/DELETE /lessons/:id): memory belongs to the user. An agent that
  // could erase or rewrite lessons could hide its own mistakes or poison what other AIs learn. Only people edit or delete,
  // from the UI or the CLI (`agentcity memory edit|rm`). Keep this list read/append only; the test pins it.

  server.registerTool('consultar_memoria', {
    description:
      'Search AgentCity shared memory for verified lessons learned (by any AI) relevant to the current task. Call before starting non-trivial work.',
    inputSchema: {
      query: z.string().min(1).describe('What you are about to do'),
      project: z.string().optional().describe('Project name to scope the search'),
      limit: z.number().int().min(1).max(20).optional().describe('Max lessons (default 5)'),
    },
  }, async ({ query, project: p, limit }) => {
    // active=1: archived lessons (duplicates, low score, stale) are not handed to agents
    const qs = new URLSearchParams({ q: query, active: '1' });
    const proj = p ?? id.project;
    if (proj) qs.set('project', proj);
    const r = await call(`/lessons?${qs}`, { method: 'GET' });
    if (!r) return unreachable(base);
    if (r.status >= 400 || !Array.isArray(r.body)) return text(`Engine error ${r.status}: ${JSON.stringify(r.body)}`, true);
    const lessons = redactDeep(r.body as Lesson[]);
    // one recall per lesson handed out: the engine scores each by the project's next test results
    const handed = lessons.slice(0, limit ?? DEFAULT_RECALL);
    if (handed.length) {
      void postEvents(handed.map((l) => event('lesson.recall', { lesson: { id: l.id, text: l.text, score: l.score } }, proj)));
    }
    if (lessons.length === 0) return text('No lessons found.');
    return text(compactLessons(lessons, limit ?? DEFAULT_RECALL));
  });

  server.registerTool('recordar', {
    description:
      'Save a lesson to AgentCity shared memory. ONLY verified lessons are stored: the fix must have passed tests, `verified` must be true and `evidence` must describe the passing test run (command + result). Unverified lessons are rejected. AgentCity also checks it recorded a passing test run of this project in the last hour.',
    inputSchema: {
      text: z.string().min(1).describe('The lesson, short and actionable'),
      evidence: z.string().min(1).describe('Passing test run: command + result'),
      verified: z.boolean().describe('Must be true: tests passed'),
      tags: z.array(z.string()).optional(),
      project: z.string().optional(),
    },
  }, async ({ text: t, evidence, verified, tags, project: p }) => {
    if (verified !== true) {
      return text('Rejected: only lessons verified by passing tests are stored. Run the tests, then call again with verified=true and the evidence.', true);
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

  server.registerTool('aceptar_propuesta', {
    description:
      'AgentCity proposes a lesson when it sees a test fail, files change and the test pass. Without id: list recent proposals of this project. ' +
      'With id + cause: save it, with the cause in one sentence. Only for real problems you fixed, never for something you broke on purpose (e.g. to test).',
    inputSchema: {
      id: z.string().optional().describe('Proposal id; omit to list'),
      cause: z.string().optional().describe('Root cause and fix in one sentence'),
    },
  }, async ({ id: pid, cause }) => {
    const proj = id.project;
    if (!pid) {
      const qs = new URLSearchParams({ recent: '1', ...(proj ? { project: proj } : {}) });
      const r = await call(`/lessons/proposals?${qs}`, { method: 'GET' });
      if (!r) return unreachable(base);
      const list = Array.isArray(r.body) ? (r.body as { id: string; command: string; files: string[] }[]) : [];
      if (!list.length) return text('No proposals.');
      return text(list.slice(0, 5).map((x) => `- ${x.id}: \`${x.command}\` fixed by ${x.files.map((f) => f.split(/[\\/]/).pop()).join(', ')}`).join('\n'));
    }
    if (!cause?.trim()) return text('Give the cause in one sentence.', true);
    const r = await call(`/lessons/proposals/${encodeURIComponent(pid)}/accept`,
      { method: 'POST', body: JSON.stringify(redactDeep({ text: cause.trim(), by: 'agent', ...(proj ? { project: proj } : {}) })) });
    if (!r) return unreachable(base);
    const body = r.body as { id?: string; error?: string } | undefined;
    if (r.status >= 400 || !body?.id) return text(`Not saved: ${body?.error ?? r.status}`, true);
    return text(`Saved lesson ${body.id}.`);
  });

  server.registerTool('pedir_aprobacion', {
    description:
      'Ask the human (via AgentCity policies / approval gate) for permission before a risky action. Returns "allow" or "deny"; respect the answer.',
    inputSchema: {
      action: z.string().min(1).describe('Tool or action name, e.g. Bash'),
      target: z.string().min(1).describe('File, command or URL affected'),
      reason: z.string().optional().describe('Why it is needed'),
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
      'Report a step you are doing or just did so it shows in AgentCity (city, 2D view, timeline).',
    inputSchema: {
      action: z.string().min(1).describe('Action name, e.g. Edit, Bash'),
      category: z.enum(STEP_CATEGORIES).optional(),
      target: z.string().optional(),
      status: z.enum(STEP_STATUSES).optional().describe('Omit for a started step; set when finished'),
      summary: z.string().optional(),
      model: z.string().optional().describe('Model id'),
      tokensIn: z.number().int().nonnegative().optional().describe('Input tokens'),
      tokensOut: z.number().int().nonnegative().optional().describe('Output tokens'),
    },
  }, async ({ action, category, target, status, summary, model: stepModel, tokensIn, tokensOut }) => {
    const resolvedModel = stepModel ?? id.model;
    const tokParts = [
      tokensIn !== undefined ? `in ${tokensIn}` : undefined,
      tokensOut !== undefined ? `out ${tokensOut}` : undefined,
    ].filter(Boolean);
    const fullSummary = [summary, tokParts.length ? tokParts.join(' · ') : undefined].filter(Boolean).join(' · ') || undefined;
    const ev = event(status ? 'step.end' : 'step.start', {
      ...(resolvedModel ? { agent: { id: id.agentId, model: resolvedModel } } : {}),
      step: { action, category: category ?? categorize(action), ...(target ? { target } : {}), ...(status ? { status } : {}), ...(fullSummary ? { summary: fullSummary } : {}) },
    });
    const r = await postEvents([ev]);
    if (!r) return unreachable(base);
    if (r.status >= 400) return text(`Engine error ${r.status} / Error del motor`, true);
    return text('ok');
  });

  server.registerTool('reportar_plan', {
    description:
      'Publish or update your plan as a tree of nodes so the human can follow and prune it in AgentCity.',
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
