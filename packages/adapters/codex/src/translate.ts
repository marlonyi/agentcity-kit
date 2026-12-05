import { categorize, createEvent, type AgentEvent, type StepCategory } from '@agent-city/spec';

/** Raw stdin payload of a Codex CLI command hook (https://developers.openai.com/codex/hooks). */
export type CodexHookInput = Record<string, unknown>;

export const SOURCE_TOOL = 'codex';

/** Codex events that can block an action (PreToolUse honours permissionDecision "deny"). */
export const PERMISSION_EVENTS = ['PreToolUse'] as const;

export function isPermissionEvent(event: string): boolean {
  return (PERMISSION_EVENTS as readonly string[]).includes(event);
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);
const short = (s: string | undefined, n = 120): string | undefined =>
  s === undefined ? undefined : s.length > n ? s.slice(0, n - 1) + '…' : s;
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

function clean<T extends Record<string, unknown>>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

function projectName(cwd: string | undefined): string | undefined {
  return cwd?.split(/[\\/]/).filter(Boolean).pop();
}

const TEST_CMD = /\b(test|tests|jest|vitest|pytest|mocha|rspec|phpunit)\b/i;

/** Shell command as a string (Codex may send a string or an argv array). */
function commandOf(ti: Record<string, unknown>): string | undefined {
  const c = ti.command ?? ti.cmd;
  if (Array.isArray(c)) return str(c.filter((x) => typeof x === 'string').join(' '));
  return str(c);
}

/** File paths touched by an apply_patch body; the patch content itself is never forwarded. */
export function patchFiles(patch: string | undefined): string[] {
  if (!patch) return [];
  const out: string[] = [];
  for (const m of patch.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)) if (m[1]) out.push(m[1].trim());
  return out;
}

type Step = {
  action: string;
  category: StepCategory;
  target?: string;
  status?: 'ok' | 'error' | 'blocked' | 'cancelled';
  reversible?: boolean;
  summary?: string;
};
type Agent = { id: string; role?: string; model?: string; parentId?: string };

/** Normalizes a Codex tool call into action/category/target without file contents. */
function toolStep(input: CodexHookInput): Step {
  const name = str(input.tool_name) ?? 'tool';
  const ti = obj(input.tool_input);
  if (name === 'apply_patch' || name === 'Edit' || name === 'Write') {
    const files = patchFiles(commandOf(ti) ?? str(ti.patch) ?? str(ti.input));
    return { action: 'apply_patch', category: 'write', target: files[0] ?? str(ti.file_path), reversible: true,
      summary: files.length ? `${files.length} file(s)` : undefined };
  }
  if (/^(bash|shell|exec_command|local_shell|unified_exec)$/i.test(name)) {
    const cmd = commandOf(ti);
    return { action: 'Shell', category: 'execute', target: cmd, summary: cmd && TEST_CMD.test(cmd) ? 'test run' : undefined };
  }
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name);
  if (mcp) return { action: mcp[2] ?? name, category: categorize(mcp[2] ?? name), target: `mcp:${mcp[1]}/${mcp[2]}` };
  return { action: name, category: categorize(name), target: str(ti.file_path) ?? str(ti.path) ?? str(ti.url) ?? str(ti.query) };
}

/** Pure translation of one Codex hook invocation into spec events (metadata and short summaries only). */
export function translate(event: string, input: CodexHookInput): AgentEvent[] {
  const cwd = str(input.cwd);
  const sessionId = str(input.session_id) ?? 'codex-unknown';
  const mainAgent: Agent = clean({ id: 'main', model: str(input.model) });

  const ev = (kind: string, step?: Step, agent: Agent = mainAgent): AgentEvent =>
    createEvent({
      source: { tool: SOURCE_TOOL },
      session: clean({ id: sessionId, cwd, project: projectName(cwd) }),
      agent: clean(agent),
      kind,
      ...(step ? { step: clean(step) } : {}),
    });
  const sub = (): Agent => ({ id: str(input.agent_id) ?? str(input.agent_type) ?? 'subagent', role: str(input.agent_type), parentId: 'main' });

  switch (event) {
    case 'SessionStart':
      return [ev('session.start', str(input.source) ? { action: 'session', category: 'other', summary: str(input.source) } : undefined)];
    case 'SessionEnd':
      return [ev('session.end')];
    case 'UserPromptSubmit':
      return [ev('step.start', { action: 'prompt', category: 'communicate', summary: short(str(input.prompt)) })];
    case 'PreToolUse':
      return [ev('step.start', toolStep(input))];
    case 'PostToolUse': {
      const resp = obj(input.tool_response);
      const exit = typeof resp.exit_code === 'number' ? resp.exit_code : undefined;
      const failed = resp.success === false || (exit !== undefined && exit !== 0) || !!resp.error;
      return [ev('step.end', { ...toolStep(input), status: failed ? 'error' : 'ok' })];
    }
    case 'SubagentStart':
      return [ev('handoff', { action: 'Task', category: 'communicate' }, sub())];
    case 'SubagentStop':
      return [ev('step.end', { action: 'Task', category: 'communicate', status: 'ok', summary: short(str(input.last_assistant_message)) }, sub())];
    case 'Stop':
      return [ev('metric', { action: 'stop', category: 'other', status: 'ok', summary: 'turn completed' })];
    default:
      return [];
  }
}
