import { categorize, createEvent, type AgentEvent, type StepCategory } from '@agent-city/spec';

/** Raw stdin payload of a Cursor hook (https://cursor.com/docs/agent/hooks). */
export type CursorHookInput = Record<string, unknown>;

export const SOURCE_TOOL = 'cursor';

/** Cursor events that can block an action and expect a `permission` answer. */
export const PERMISSION_EVENTS = [
  'beforeShellExecution', 'beforeMCPExecution', 'beforeReadFile', 'preToolUse', 'subagentStart',
] as const;

export function isPermissionEvent(event: string): boolean {
  return (PERMISSION_EVENTS as readonly string[]).includes(event);
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);
const short = (s: string | undefined, n = 120): string | undefined =>
  s === undefined ? undefined : s.length > n ? s.slice(0, n - 1) + '…' : s;

/** Drops undefined values so events stay compact. */
function clean<T extends Record<string, unknown>>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

function projectName(cwd: string | undefined): string | undefined {
  return cwd?.split(/[\\/]/).filter(Boolean).pop();
}

const TEST_CMD = /\b(test|tests|jest|vitest|pytest|mocha|rspec|phpunit)\b/i;
/** Shell is always category 'execute' (e.g. `rm -rf tests && npm test` is not a harmless test run). */
const shellSummary = (cmd: unknown): string | undefined => (typeof cmd === 'string' && TEST_CMD.test(cmd) ? 'test run' : undefined);

type Step = {
  action: string;
  category: StepCategory;
  target?: string;
  status?: 'ok' | 'error' | 'blocked' | 'cancelled';
  reversible?: boolean;
  durationMs?: number;
  summary?: string;
};
type Agent = { id: string; role?: string; model?: string; parentId?: string };

/**
 * Pure translation of one Cursor hook invocation into spec events.
 * Never includes file contents, full prompts or tool outputs: only metadata and short summaries.
 */
export function translate(event: string, input: CursorHookInput): AgentEvent[] {
  const roots = Array.isArray(input.workspace_roots)
    ? input.workspace_roots.filter((r): r is string => typeof r === 'string')
    : [];
  const cwd = str(input.cwd) ?? roots[0];
  const sessionId = str(input.conversation_id) ?? str(input.session_id) ?? 'cursor-unknown';
  const mainAgent: Agent = clean({ id: 'main', model: str(input.model) });

  const ev = (kind: string, step?: Step, agent: Agent = mainAgent): AgentEvent =>
    createEvent({
      source: clean({ tool: SOURCE_TOOL, version: str(input.cursor_version) }),
      session: clean({ id: sessionId, cwd, project: projectName(cwd) }),
      agent: clean(agent),
      kind,
      ...(step ? { step: clean(step) } : {}),
    });
  const tool = (kind: 'step.start' | 'step.end', action: string, extra: Partial<Step> = {}): AgentEvent =>
    ev(kind, { action, category: categorize(action), ...extra });

  const durationMs = num(input.duration) ?? num(input.duration_ms);
  switch (event) {
    case 'sessionStart':
      return [ev('session.start')];
    case 'sessionEnd':
      return [ev('session.end', str(input.reason) ? { action: 'session', category: 'other', summary: short(str(input.reason)) } : undefined)];
    case 'beforeShellExecution':
      return [ev('step.start', { action: 'Shell', category: 'execute', target: str(input.command), summary: shellSummary(input.command) })];
    case 'afterShellExecution':
      return [ev('step.end', { action: 'Shell', category: 'execute', target: str(input.command), status: 'ok', durationMs, summary: shellSummary(input.command) })];
    case 'beforeMCPExecution':
    case 'afterMCPExecution': {
      const name = str(input.tool_name) ?? 'mcp';
      const server = str(input.mcp_server_name);
      const target = server ? `mcp:${server}/${name}` : `mcp:${name}`;
      return event === 'beforeMCPExecution'
        ? [tool('step.start', name, { target })]
        : [tool('step.end', name, { target, status: 'ok', durationMs })];
    }
    case 'beforeReadFile':
      return [tool('step.start', 'Read', { target: str(input.file_path) })];
    case 'afterFileEdit': {
      const edits = Array.isArray(input.edits) ? input.edits.length : 0;
      return [tool('step.end', 'Edit', { target: str(input.file_path), status: 'ok', reversible: true, summary: `${edits} edit(s)` })];
    }
    case 'beforeSubmitPrompt':
      return [ev('step.start', { action: 'prompt', category: 'communicate', summary: short(str(input.prompt)) })];
    case 'preToolUse':
    case 'postToolUse':
    case 'postToolUseFailure': {
      const name = str(input.tool_name) ?? 'tool';
      const ti = input.tool_input && typeof input.tool_input === 'object' ? (input.tool_input as Record<string, unknown>) : {};
      const target = str(ti.file_path) ?? str(ti.path) ?? str(ti.command) ?? str(ti.url);
      if (event === 'preToolUse') return [tool('step.start', name, { target })];
      const failed = event === 'postToolUseFailure';
      const status = failed ? (input.failure_type === 'permission_denied' ? 'blocked' : 'error') : 'ok';
      return [tool('step.end', name, { target, status, durationMs, summary: failed ? short(str(input.error_message)) : undefined })];
    }
    case 'subagentStart':
      return [ev(
        'handoff',
        { action: 'Task', category: 'communicate', summary: short(str(input.task)) },
        { id: str(input.subagent_id) ?? 'subagent', role: str(input.subagent_type), model: str(input.subagent_model), parentId: 'main' },
      )];
    case 'subagentStop':
      return [ev(
        'step.end',
        {
          action: 'Task', category: 'communicate', status: input.status === 'completed' ? 'ok' : 'error', durationMs,
          summary: short(str(input.summary) ?? str(input.description)),
        },
        { id: str(input.subagent_id) ?? str(input.subagent_type) ?? 'subagent', role: str(input.subagent_type), parentId: 'main' },
      )];
    case 'stop': {
      const s = str(input.status) ?? 'ended';
      const status = s === 'completed' ? 'ok' : s === 'aborted' ? 'cancelled' : 'error';
      return [ev('metric', { action: 'stop', category: 'other', status, summary: `turn ${s}` })];
    }
    default:
      return [];
  }
}
