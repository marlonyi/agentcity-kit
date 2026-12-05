import fs from 'node:fs';
import path from 'node:path';

const projectCache = new Map<string, string>();
/** Name of the git repository containing cwd (its root folder); the folder itself when there is none. */
export function projectName(cwd: string): string {
  const hit = projectCache.get(cwd);
  if (hit) return hit;
  let dir = path.resolve(cwd);
  let name = path.basename(dir);
  for (let i = 0; i < 25; i++) {
    try { if (fs.existsSync(path.join(dir, '.git'))) { name = path.basename(dir); break; } } catch { break; }
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  if (projectCache.size > 200) projectCache.clear();
  projectCache.set(cwd, name);
  return name;
}
import { createEvent, categorize, type AgentEvent, type PlanNode } from '@agent-city/spec';

/** Stdin payload sent by Claude Code to command hooks (fields vary per event). */
export type HookInput = {
  session_id?: string;
  transcript_path?: string;
  cwd?: string;
  hook_event_name?: string;
  permission_mode?: string;
  agent_id?: string;
  agent_type?: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  tool_response?: unknown;
  tool_use_id?: string;
  prompt?: string;
  message?: string;
  source?: string;
  reason?: string;
  [k: string]: unknown;
};

const TOOL = 'claude-code';
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);
const short = (s: string, n = 120): string => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** Picks the most meaningful target of a tool call. */
export function toolTarget(input: Record<string, unknown> | undefined): string | undefined {
  if (!input) return undefined;
  return str(input.file_path) ?? str(input.notebook_path) ?? str(input.command) ?? str(input.url)
    ?? str(input.pattern) ?? str(input.path) ?? str(input.query) ?? str(input.description);
}

const DESTRUCTIVE_CMD = /\b(rm|rmdir|del|erase|rd|mv|move|dd|mkfs|format|shred|truncate|chmod|chown)\b|git\s+(push|reset|clean|checkout|rebase|branch\s+-D)|Remove-Item|>\s*[^&|]/i;

/** false when the action cannot be undone easily (destructive shell commands, overwriting files). */
export function isReversible(tool: string, input: Record<string, unknown> | undefined): boolean {
  if (tool === 'Bash' || tool === 'PowerShell') return !DESTRUCTIVE_CMD.test(str(input?.command) ?? '');
  if (tool === 'Write') return false;
  return true;
}

function todoNodes(input: Record<string, unknown> | undefined): PlanNode[] {
  const todos = Array.isArray(input?.todos) ? (input.todos as Record<string, unknown>[]) : [];
  return todos.map((t, i) => {
    const s = str(t.status);
    const state: PlanNode['state'] = s === 'completed' ? 'done' : s === 'in_progress' ? 'active' : 'pending';
    return { id: str(t.id) ?? `todo-${i + 1}`, label: short(str(t.content) ?? str(t.activeForm) ?? `todo ${i + 1}`, 200), state };
  });
}

function responseIsError(r: unknown): boolean {
  if (!r || typeof r !== 'object') return false;
  const o = r as Record<string, unknown>;
  return o.is_error === true || o.success === false || (typeof o.error === 'string' && o.error.length > 0)
    || (typeof o.interrupted === 'boolean' && o.interrupted);
}

/** Pure translation of a Claude Code hook payload into spec events. Never throws for well-formed objects. */
export function translate(h: HookInput, eventName: string = h.hook_event_name ?? ''): AgentEvent[] {
  const cwd = str(h.cwd);
  const base = {
    source: { tool: TOOL },
    session: { id: str(h.session_id) ?? 'unknown', ...(cwd ? { cwd, project: projectName(cwd) } : {}) },
    agent: {
      id: str(h.agent_id) ?? 'main',
      ...(str(h.agent_type) ? { role: str(h.agent_type) } : {}),
      ...(str(h.model) ? { model: str(h.model) } : {}),
    },
    // the engine reads token usage per agent and model from it (only inside ~/.claude); never its content elsewhere
    ...(str(h.transcript_path) ? { transcriptPath: str(h.transcript_path) } : {}),
  };
  const tool = str(h.tool_name) ?? 'unknown';
  const target = toolTarget(h.tool_input);
  const stepBase = {
    action: tool,
    category: categorize(tool),
    ...(target ? { target } : {}),
    reversible: isReversible(tool, h.tool_input),
    ...(str(h.tool_use_id) ? { toolUseId: str(h.tool_use_id) } : {}),
  };
  switch (eventName) {
    case 'PreToolUse':
      return [createEvent({ ...base, kind: 'step.start', step: { ...stepBase, summary: short(`${tool}${target ? ' ' + target : ''}`) } })];
    case 'PostToolUse': {
      const err = responseIsError(h.tool_response);
      const out: AgentEvent[] = [createEvent({
        ...base, kind: 'step.end',
        step: { ...stepBase, status: err ? 'error' : 'ok', summary: short(`${tool}${target ? ' ' + target : ''}${err ? ' (error)' : ''}`) },
      })];
      if (tool === 'TodoWrite') out.push(createEvent({ ...base, kind: 'plan.update', plan: { nodes: todoNodes(h.tool_input) } }));
      return out;
    }
    case 'PostToolUseFailure':
      // a tool that failed (e.g. a test command exiting non-zero): recorded so a later lesson cannot lean on an older pass
      return [createEvent({
        ...base, kind: 'step.end', step: { ...stepBase, status: 'error', summary: short(`${tool}${target ? ' ' + target : ''} (error)`) },
      })];
    case 'SessionStart':
      return [createEvent({ ...base, kind: 'session.start', step: { action: 'SessionStart', category: 'other', summary: `session ${str(h.source) ?? 'startup'}` } })];
    case 'SessionEnd':
      return [createEvent({ ...base, kind: 'session.end', step: { action: 'SessionEnd', category: 'other', summary: str(h.reason) ?? 'ended' } })];
    case 'Stop':
      return [createEvent({ ...base, kind: 'metric', step: { action: 'Stop', category: 'other', status: 'ok', summary: 'turn finished' } })];
    case 'SubagentStop':
      return [createEvent({ ...base, kind: 'handoff', step: { action: 'SubagentStop', category: 'communicate', status: 'ok', summary: short(`subagent ${str(h.agent_type) ?? str(h.agent_id) ?? ''} finished`.trim()) } })];
    case 'UserPromptSubmit':
      return [createEvent({ ...base, kind: 'step.end', step: { action: 'UserPrompt', category: 'communicate', status: 'ok', summary: short(str(h.prompt) ?? '') } })];
    case 'Notification':
      return [createEvent({ ...base, kind: 'step.end', step: { action: 'Notification', category: 'communicate', status: 'ok', summary: short(str(h.message) ?? '') } })];
    default:
      return [];
  }
}
