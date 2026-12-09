import { categorize, createEvent, type AgentEvent, type StepCategory } from '@agent-city/spec';

/** Raw stdin payload of a Gemini CLI command hook (https://geminicli.com/docs/hooks/reference). */
export type GeminiHookInput = Record<string, unknown>;

export const SOURCE_TOOL = 'gemini';

/** Gemini events that can block an action (BeforeTool honours `decision: "deny"`). */
export const PERMISSION_EVENTS = ['BeforeTool'] as const;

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

/** Gemini built-in tool names -> spec action names understood by categorize(). */
const ACTIONS: Record<string, string> = {
  run_shell_command: 'Shell',
  write_file: 'Write',
  replace: 'Edit',
  read_file: 'Read',
  read_many_files: 'Read',
  list_directory: 'ls',
  glob: 'Glob',
  search_file_content: 'Grep',
  grep_search: 'Grep',
  web_fetch: 'WebFetch',
  google_web_search: 'WebSearch',
  write_todos: 'TodoWrite',
  save_memory: 'save_memory',
};

type Step = {
  action: string;
  category: StepCategory;
  target?: string;
  status?: 'ok' | 'error' | 'blocked' | 'cancelled';
  reversible?: boolean;
  summary?: string;
};

function toolStep(input: GeminiHookInput): Step {
  const name = str(input.tool_name) ?? 'tool';
  const ti = obj(input.tool_input);
  const mcp = obj(input.mcp_context);
  const server = str(mcp.server_name);
  if (server || name.startsWith('mcp_')) {
    const tool = str(mcp.tool_name) ?? name;
    return { action: tool, category: categorize(tool), target: server ? `mcp:${server}/${tool}` : `mcp:${name}` };
  }
  const action = ACTIONS[name] ?? name;
  if (action === 'Shell') {
    const cmd = str(ti.command);
    return { action, category: 'execute', target: cmd, summary: cmd && TEST_CMD.test(cmd) ? 'test run' : undefined };
  }
  const category = categorize(action);
  return clean({
    action,
    category,
    target: str(ti.file_path) ?? str(ti.absolute_path) ?? str(ti.path) ?? str(ti.dir_path) ?? str(ti.url) ?? str(ti.pattern) ?? str(ti.query),
    reversible: category === 'write' ? true : undefined,
  });
}

/** Pure translation of one Gemini CLI hook invocation into spec events (metadata and short summaries only). */
export function translate(event: string, input: GeminiHookInput): AgentEvent[] {
  const cwd = str(input.cwd);
  const sessionId = str(input.session_id) ?? 'gemini-unknown';
  const model = str(input.model);
  const ev = (kind: string, step?: Step): AgentEvent =>
    createEvent({
      source: { tool: SOURCE_TOOL },
      session: clean({ id: sessionId, cwd, project: projectName(cwd) }),
      agent: clean({ id: 'main', model }),
      kind,
      ...(step ? { step: clean(step) } : {}),
    });

  switch (event) {
    case 'SessionStart':
      return [ev('session.start', str(input.source) ? { action: 'session', category: 'other', summary: str(input.source) } : undefined)];
    case 'SessionEnd':
      return [ev('session.end', str(input.reason) ? { action: 'session', category: 'other', summary: str(input.reason) } : undefined)];
    case 'BeforeAgent':
      return [ev('step.start', { action: 'prompt', category: 'communicate', summary: short(str(input.prompt)) })];
    case 'AfterAgent':
      return [ev('metric', { action: 'stop', category: 'other', status: 'ok', summary: 'turn completed' })];
    case 'BeforeTool':
      return [ev('step.start', toolStep(input))];
    case 'AfterTool': {
      const err = short(str(obj(input.tool_response).error));
      const step = toolStep(input);
      return [ev('step.end', { ...step, status: err ? 'error' : 'ok', summary: err ?? step.summary })];
    }
    case 'Notification':
      return [ev('step.end', { action: 'Notification', category: 'communicate', status: 'ok', summary: short(str(input.message)) })];
    default:
      return [];
  }
}
