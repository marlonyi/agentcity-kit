import http from 'node:http';
import { APPROVAL_TIMEOUT_MS, HOOK_CONNECT_TIMEOUT_MS, engineUrl, type PreToolResponse } from '@agent-city/spec';
import { isPermissionEvent, translate, type CursorHookInput } from './translate.js';

export type HookOutput = Record<string, unknown> | null;

/** Default answer when the engine is unreachable or anything fails: never break the agent. */
export function allowOutput(event: string): HookOutput {
  if (isPermissionEvent(event)) return { permission: 'allow' };
  if (event === 'beforeSubmitPrompt') return { continue: true };
  return null;
}

type PostOpts = { base: string; connectTimeoutMs: number; totalTimeoutMs: number };

/** POSTs JSON to the engine; aborts fast if the TCP connection is not established in time. */
/** Error from postJson; `connected` tells whether the TCP connection to the engine was established. */
export class PostError extends Error {
  constructor(message: string, readonly connected: boolean) {
    super(message);
  }
}

export function postJson(path: string, body: unknown, o: PostOpts): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let connected = false;
    const data = JSON.stringify(body);
    const req = http.request(
      new URL(path, o.base),
      { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          clearTimeout(total);
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch {
            resolve(undefined);
          }
        });
        res.on('error', (e) => reject(new PostError(e.message, true)));
      },
    );
    const connect = setTimeout(() => req.destroy(new Error('connect timeout')), o.connectTimeoutMs);
    const total = setTimeout(() => req.destroy(new Error('timeout')), o.totalTimeoutMs);
    req.on('socket', (s) => {
      const onConnect = (): void => {
        connected = true;
        clearTimeout(connect);
      };
      if (!s.connecting) onConnect();
      else s.once('connect', onConnect);
    });
    req.on('error', (e) => {
      clearTimeout(connect);
      clearTimeout(total);
      reject(new PostError(e.message, connected));
    });
    req.end(data);
  });
}

export const NO_DECISION_MSG = 'AgentCity no recibió decisión a tiempo';

/** Events where Cursor honours permission "ask" (https://cursor.com/docs/agent/hooks). */
const ASK_EVENTS = ['beforeShellExecution', 'beforeMCPExecution'];

/** Answer when the engine was reached but gave no decision in time: let the user decide, or deny clearly. */
export function noDecisionOutput(event: string): HookOutput {
  if (ASK_EVENTS.includes(event)) return { permission: 'ask', user_message: NO_DECISION_MSG, agent_message: NO_DECISION_MSG };
  if (event === 'preToolUse') return { permission: 'deny', user_message: NO_DECISION_MSG, agent_message: NO_DECISION_MSG };
  return { permission: 'deny', user_message: NO_DECISION_MSG };
}

export type RunHookOptions = { engine?: string; connectTimeoutMs?: number; totalTimeoutMs?: number };

/** Runs one hook invocation and returns the JSON Cursor expects on stdout (or null for no output). */
export async function runHook(event: string, rawInput: string, opts: RunHookOptions = {}): Promise<HookOutput> {
  const fallback = allowOutput(event);
  try {
    let input: CursorHookInput = {};
    try {
      const parsed: unknown = rawInput.trim() ? JSON.parse(rawInput) : {};
      if (parsed && typeof parsed === 'object') input = parsed as CursorHookInput;
    } catch {
      input = {};
    }
    const events = translate(event, input);
    const [first] = events;
    if (!first) return fallback;
    const o = { base: opts.engine ?? engineUrl(), connectTimeoutMs: opts.connectTimeoutMs ?? HOOK_CONNECT_TIMEOUT_MS };
    if (isPermissionEvent(event)) {
      let res: PreToolResponse | undefined;
      try {
        res = (await postJson('/hooks/pre-tool', { event: first }, {
          ...o,
          totalTimeoutMs: opts.totalTimeoutMs ?? APPROVAL_TIMEOUT_MS + 10_000,
        })) as PreToolResponse | undefined;
      } catch (e) {
        // Unreachable engine => allow (never break the agent); connected but no decision => ask/deny.
        return e instanceof PostError && e.connected ? noDecisionOutput(event) : fallback;
      }
      if (res?.decision !== 'allow' && res?.decision !== 'deny') return noDecisionOutput(event);
      if (res?.decision === 'deny') {
        const msg = `AgentCity: ${res.reason ?? 'blocked by policy'}`;
        return event === 'beforeReadFile' || event === 'subagentStart'
          ? { permission: 'deny', user_message: msg }
          : { permission: 'deny', user_message: msg, agent_message: msg };
      }
      return fallback;
    }
    await postJson('/events', events, { ...o, totalTimeoutMs: 1000 }).catch(() => undefined);
    return fallback;
  } catch {
    return fallback;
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
