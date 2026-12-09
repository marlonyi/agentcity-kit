#!/usr/bin/env node
import path from 'node:path';
import {
  APPROVAL_TIMEOUT_MS,
  categorize,
  createEvent,
  engineUrl,
  redactDeep,
  type AgentEvent,
  type PreToolRequest,
  type PreToolResponse,
  type StepCategory,
} from '@agent-city/spec';

type AntigravityHookInput = {
  hookEventName?: string;
  conversationId?: string;
  workspacePaths?: string[];
  transcriptPath?: string;
  cwd?: string;
  modelName?: string;
  error?: string;
  toolCall?: {
    id?: string;
    name?: string;
    args?: Record<string, unknown>;
  };
};

const TOOL_MAP: Record<string, { action: string; category?: StepCategory }> = {
  read_file: { action: 'Read', category: 'read' },
  view_file: { action: 'Read', category: 'read' },
  edit_file: { action: 'Edit', category: 'write' },
  write_file: { action: 'Write', category: 'write' },
  run_command: { action: 'Shell', category: 'execute' },
  search_web: { action: 'WebSearch', category: 'search' },
  grep_search: { action: 'Grep', category: 'search' },
  find_by_name: { action: 'Glob', category: 'search' },
  invoke_subagent: { action: 'Task', category: 'communicate' },
  call_mcp_tool: { action: 'MCP', category: 'communicate' },
};

const TEST_CMD = /\b(test|tests|jest|vitest|pytest|mocha|rspec|phpunit)\b/i;

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined);
const short = (s: string | undefined, max = 140): string | undefined =>
  s === undefined ? undefined : s.length > max ? `${s.slice(0, max - 1)}…` : s;

function extractTarget(args: Record<string, unknown> | undefined): string | undefined {
  if (!args) return undefined;
  return (
    str(args.Path) ??
    str(args.path) ??
    str(args.CommandLine) ??
    str(args.command) ??
    str(args.query) ??
    str(args.ToolName) ??
    str(args.Role)
  );
}

export function translateAntigravityHook(input: AntigravityHookInput): AgentEvent | undefined {
  const hook = str(input.hookEventName);
  if (!hook) return undefined;
  const cwd = str(input.cwd) ?? (Array.isArray(input.workspacePaths) ? str(input.workspacePaths[0]) : undefined);
  const project = cwd ? path.basename(cwd) : undefined;
  const sessionId = str(input.conversationId) ?? 'antigravity-unknown';
  const rawModel = str(input.modelName);
  const model = rawModel && rawModel.toLowerCase() !== 'auto' ? rawModel : process.env.AGENTCITY_MODEL ?? 'gemini-4-neon';
  const transcriptPath = str(input.transcriptPath);

  const base = {
    source: { tool: 'antigravity' },
    session: { id: sessionId, ...(cwd ? { cwd } : {}), ...(project ? { project } : {}) },
    agent: { id: 'main', model },
  };
  const attach = (ev: AgentEvent): AgentEvent =>
    transcriptPath ? ({ ...ev, transcriptPath } as AgentEvent) : ev;

  if (hook === 'SessionStart') {
    return attach(redactDeep(createEvent({ ...base, kind: 'session.start' })));
  }
  if (hook === 'Stop') {
    return attach(redactDeep(createEvent({ ...base, kind: 'metric', step: { action: 'stop', category: 'other', status: 'ok', summary: 'turn completed' } })));
  }
  if (hook === 'PreToolUse' || hook === 'PostToolUse') {
    const rawName = str(input.toolCall?.name) ?? 'tool';
    // Avoid infinite feedback loop on AgentCity's own MCP calls
    if (rawName === 'call_mcp_tool' && str(input.toolCall?.args?.ServerName) === 'agentcity') {
      return undefined;
    }
    const mapped = TOOL_MAP[rawName] ?? { action: rawName };
    const category = mapped.category ?? categorize(mapped.action);
    const target = short(extractTarget(input.toolCall?.args), 160);
    const isTest = mapped.action === 'Shell' && target && TEST_CMD.test(target);
    const err = short(str(input.error), 140);
    const summary = err ?? (isTest ? 'test run' : undefined);
    return attach(
      redactDeep(
        createEvent({
          ...base,
          kind: hook === 'PreToolUse' ? 'step.start' : 'step.end',
          step: {
            action: mapped.action,
            category,
            ...(target ? { target } : {}),
            ...(hook === 'PostToolUse' ? { status: err ? 'error' : 'ok' } : {}),
            ...(category === 'write' ? { reversible: true } : {}),
            ...(summary ? { summary } : {}),
          },
        }),
      ),
    );
  }
  return undefined;
}

async function readStdin(timeoutMs = 1000): Promise<string> {
  return new Promise((resolve) => {
    let data = '';
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(data);
    };
    const timer = setTimeout(finish, timeoutMs);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk: string) => { data += chunk; });
    process.stdin.on('end', finish);
    process.stdin.on('error', finish);
  });
}

async function postJson<T>(url: string, body: unknown, timeoutMs: number): Promise<T | undefined> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return undefined;
    return (await res.json()) as T;
  } catch {
    return undefined;
  }
}

async function main(): Promise<void> {
  const raw = await readStdin();
  if (!raw.trim()) {
    process.stdout.write('{}\n');
    return;
  }
  let input: AntigravityHookInput;
  try {
    input = JSON.parse(raw) as AntigravityHookInput;
  } catch {
    process.stdout.write('{}\n');
    return;
  }

  const hook = str(input.hookEventName);
  const ev = translateAntigravityHook(input);
  if (!ev) {
    process.stdout.write(hook === 'PreToolUse' ? '{"decision":"allow"}\n' : '{}\n');
    return;
  }

  const base = engineUrl().replace(/\/$/, '');
  if (hook === 'PreToolUse') {
    const req: PreToolRequest = { event: ev };
    const r = await postJson<PreToolResponse>(`${base}/hooks/pre-tool`, req, APPROVAL_TIMEOUT_MS + 2000);
    if (r?.decision === 'deny') {
      process.stdout.write(JSON.stringify({ decision: 'deny', ...(r.reason ? { reason: r.reason } : {}) }) + '\n');
      return;
    }
    process.stdout.write('{"decision":"allow"}\n');
    return;
  }

  await postJson(`${base}/events`, [ev], 800);
  if (hook === 'SessionStart') {
    await postJson(
      `${base}/lessons/brief`,
      { project: ev.session.project, sessionId: ev.session.id, tool: 'antigravity' },
      500,
    );
  }
  process.stdout.write('{}\n');
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]).endsWith('antigravity-hook.js');
if (isEntry) {
  main().catch(() => {
    process.stdout.write('{}\n');
  });
}
