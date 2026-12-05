import http from 'node:http';
import { APPROVAL_TIMEOUT_MS, DEFAULT_HOST, DEFAULT_PORT, HOOK_CONNECT_TIMEOUT_MS, type PreToolResponse } from '@agent-city/spec';
import { translate, type HookInput } from './translate.js';
import { modelTeamEnabled, sessionStartOutput } from './models.js';

export type HookResult = { exitCode: 0; stdout: string };
export type HookOptions = {
  port?: number; host?: string; connectTimeoutMs?: number; responseTimeoutMs?: number;
  /** ~/.agentcity by default; tests point it elsewhere. */
  agentcityHome?: string;
};

const FIRE_AND_FORGET_TIMEOUT_MS = 300;
/** The brief is one indexed query; past this the session starts without it. */
const BRIEF_TIMEOUT_MS = 400;

export type PostResult = { connected: boolean; value: unknown };

/** POST JSON; resolves undefined on any failure. The TCP connection must be established within connectTimeoutMs. */
export async function postJson(
  url: { host: string; port: number; path: string },
  body: unknown,
  connectTimeoutMs: number,
  responseTimeoutMs: number,
): Promise<unknown> {
  return (await postJsonDetailed(url, body, connectTimeoutMs, responseTimeoutMs)).value;
}

/** Like postJson, but also reports whether the TCP connection to the engine was established. */
export function postJsonDetailed(
  url: { host: string; port: number; path: string },
  body: unknown,
  connectTimeoutMs: number,
  responseTimeoutMs: number,
): Promise<PostResult> {
  return new Promise((resolve) => {
    let done = false;
    let connected = false;
    let timer: NodeJS.Timeout | undefined;
    const finish = (v: unknown): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ connected, value: v });
    };
    const data = JSON.stringify(body);
    const req = http.request(
      {
        host: url.host, port: url.port, path: url.path, method: 'POST', agent: false,
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          try { finish(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { finish(undefined); }
        });
        res.on('error', () => finish(undefined));
      },
    );
    timer = setTimeout(() => { req.destroy(); finish(undefined); }, connectTimeoutMs);
    req.on('socket', (s) => s.on('connect', () => {
      connected = true;
      clearTimeout(timer);
      timer = setTimeout(() => { req.destroy(); finish(undefined); }, responseTimeoutMs);
    }));
    req.on('error', () => finish(undefined));
    req.end(data);
  });
}

/** Claude Code PreToolUse JSON output (hookSpecificOutput.permissionDecision). */
export function decisionOutput(res: PreToolResponse): Record<string, unknown> {
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: res.decision,
      permissionDecisionReason: res.reason ?? (res.decision === 'deny' ? 'Blocked by AgentCity policy' : 'Allowed by AgentCity'),
    },
  };
}

/** PreToolUse "ask" output used when the engine connected but gave no decision in time. */
export function askOutput(): Record<string, unknown> {
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'ask',
      permissionDecisionReason: 'AgentCity no recibió decisión a tiempo',
    },
  };
}

/** Runs one hook invocation. Always exit 0: AgentCity must never break the user's agent. */
export async function runHook(eventName: string, stdinText: string, opts: HookOptions = {}): Promise<HookResult> {
  const silent: HookResult = { exitCode: 0, stdout: '' };
  try {
    const input = JSON.parse(stdinText) as HookInput;
    const name = eventName || input.hook_event_name || '';
    const events = translate(input, name);
    if (events.length === 0) return silent;
    const port = opts.port ?? (Number(process.env.AGENTCITY_PORT) || DEFAULT_PORT);
    const host = opts.host ?? DEFAULT_HOST;
    const connect = opts.connectTimeoutMs ?? HOOK_CONNECT_TIMEOUT_MS;
    if (name === 'PreToolUse') {
      const r = await postJsonDetailed({ host, port, path: '/hooks/pre-tool' }, { event: events[0] }, connect,
        opts.responseTimeoutMs ?? APPROVAL_TIMEOUT_MS + 10_000);
      const res = r.value as PreToolResponse | undefined;
      if (!res || (res.decision !== 'allow' && res.decision !== 'deny')) {
        // Engine unreachable: stay silent (never break the agent). Connected but no decision in time:
        // hand the decision back to the user through Claude Code's own permission prompt.
        if (!r.connected) return silent;
        return { exitCode: 0, stdout: JSON.stringify(askOutput()) };
      }
      // A plain policy "allow" (no approval requestId) must not override Claude Code's own permission
      // prompts: stay silent so the user's normal permission flow still applies. Only deny, or an
      // allow that a human explicitly approved, produces a decision.
      if (res.decision === 'allow' && !res.requestId) return silent;
      return { exitCode: 0, stdout: JSON.stringify(decisionOutput(res)) };
    }
    await postJson({ host, port, path: '/events' }, events, connect, opts.responseTimeoutMs ?? FIRE_AND_FORGET_TIMEOUT_MS);
    if (name === 'SessionStart') {
      // the project's best verified lessons, in a few lines, so the agent does not re-discover them (fewer tokens)
      const brief = await postJson({ host, port, path: '/lessons/brief' },
        { sessionId: events[0]!.session.id, project: events[0]!.session.project, tool: 'claude-code' }, connect, BRIEF_TIMEOUT_MS);
      const memory = typeof (brief as { text?: unknown } | undefined)?.text === 'string' ? (brief as { text: string }).text : '';
      // model team (opt-in): a local flag file, works even when the engine is not running
      const out = sessionStartOutput(modelTeamEnabled(opts.agentcityHome), memory);
      if (out) return { exitCode: 0, stdout: JSON.stringify(out) };
    }
    return silent;
  } catch {
    return silent;
  }
}

export type ReadableLike = NodeJS.ReadableStream & { isTTY?: boolean };

/**
 * Reads hook stdin. Resolves as soon as the stream ends OR the accumulated text is valid JSON,
 * with an absolute cap of maxMs; resolves '' if no data at all arrives within idleMs.
 */
export function readStdin(stream: ReadableLike = process.stdin, maxMs = 1000, idleMs = 200): Promise<string> {
  return new Promise((resolve) => {
    if (stream.isTTY) return resolve('');
    let text = '';
    let gotData = false;
    let done = false;
    const onData = (c: Buffer | string): void => {
      gotData = true;
      text += typeof c === 'string' ? c : c.toString('utf8');
      try {
        JSON.parse(text);
        finish(text);
      } catch {
        /* keep reading */
      }
    };
    const finish = (v: string): void => {
      if (done) return;
      done = true;
      clearTimeout(cap);
      clearTimeout(idle);
      stream.removeListener('data', onData);
      stream.pause();
      resolve(v);
    };
    const cap = setTimeout(() => finish(text), maxMs);
    const idle = setTimeout(() => {
      if (!gotData) finish('');
    }, idleMs);
    stream.on('data', onData);
    stream.on('end', () => finish(text));
    stream.on('error', () => finish(''));
  });
}
