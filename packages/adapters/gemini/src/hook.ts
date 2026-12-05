import { APPROVAL_TIMEOUT_MS, HOOK_CONNECT_TIMEOUT_MS, engineUrl, type PreToolResponse } from '@agent-city/spec';
import { PostError, postJson } from './transport.js';
import { isPermissionEvent, translate, type GeminiHookInput } from './translate.js';

export type HookOutput = Record<string, unknown> | null;

export const NO_DECISION_MSG = 'AgentCity no recibió decisión a tiempo';

/** Gemini BeforeTool deny (https://geminicli.com/docs/hooks/reference): exit 0 + `decision: "deny"`. */
export function denyOutput(reason: string): HookOutput {
  return { decision: 'deny', reason, systemMessage: reason };
}

/**
 * Engine reached but no decision in time. Gemini hooks only document allow/deny (no "ask"),
 * so deny with a clear reason instead of silently letting the tool run.
 */
export function noDecisionOutput(): HookOutput {
  return denyOutput(NO_DECISION_MSG);
}

export type RunHookOptions = { engine?: string; connectTimeoutMs?: number; totalTimeoutMs?: number };

/**
 * Runs one hook invocation and returns the JSON Gemini CLI expects on stdout (null = no output, exit 0).
 * A policy "allow" yields null: returning `decision: "allow"` could skip Gemini's own confirmation.
 */
export async function runHook(event: string, rawInput: string, opts: RunHookOptions = {}): Promise<HookOutput> {
  try {
    let input: GeminiHookInput = {};
    try {
      const parsed: unknown = rawInput.trim() ? JSON.parse(rawInput) : {};
      if (parsed && typeof parsed === 'object') input = parsed as GeminiHookInput;
    } catch {
      input = {};
    }
    const name = event || (typeof input.hook_event_name === 'string' ? input.hook_event_name : '');
    const events = translate(name, input);
    const [first] = events;
    if (!first) return null;
    const o = { base: opts.engine ?? engineUrl(), connectTimeoutMs: opts.connectTimeoutMs ?? HOOK_CONNECT_TIMEOUT_MS };
    if (isPermissionEvent(name)) {
      let res: PreToolResponse | undefined;
      try {
        res = (await postJson('/hooks/pre-tool', { event: first }, {
          ...o,
          totalTimeoutMs: opts.totalTimeoutMs ?? APPROVAL_TIMEOUT_MS + 10_000,
        })) as PreToolResponse | undefined;
      } catch (e) {
        return e instanceof PostError && e.connected ? noDecisionOutput() : null;
      }
      if (res?.decision === 'deny') return denyOutput(`AgentCity: ${res.reason ?? 'blocked by policy'}`);
      if (res?.decision === 'allow') return null;
      return noDecisionOutput();
    }
    await postJson('/events', events, { ...o, totalTimeoutMs: 1000 }).catch(() => undefined);
    return null;
  } catch {
    return null;
  }
}
