import { APPROVAL_TIMEOUT_MS, HOOK_CONNECT_TIMEOUT_MS, engineUrl, type PreToolResponse } from '@agent-city/spec';
import { PostError, postJson } from './transport.js';
import { isPermissionEvent, translate, type CodexHookInput } from './translate.js';

export type HookOutput = Record<string, unknown> | null;

export const NO_DECISION_MSG = 'AgentCity no recibió decisión a tiempo';

/** Codex PreToolUse deny (https://developers.openai.com/codex/hooks). */
export function denyOutput(reason: string): HookOutput {
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } };
}

/**
 * Engine reached but no decision in time. Codex marks PreToolUse "ask" as a failed hook and lets
 * the tool run, so asking is not possible here: deny with a clear reason instead.
 */
export function noDecisionOutput(): HookOutput {
  return denyOutput(NO_DECISION_MSG);
}

export type RunHookOptions = { engine?: string; connectTimeoutMs?: number; totalTimeoutMs?: number };

/**
 * Runs one hook invocation and returns the JSON Codex expects on stdout (null = no output, exit 0).
 * A policy "allow" always yields null so Codex's own approval policy and sandbox still apply.
 */
export async function runHook(event: string, rawInput: string, opts: RunHookOptions = {}): Promise<HookOutput> {
  try {
    let input: CodexHookInput = {};
    try {
      const parsed: unknown = rawInput.trim() ? JSON.parse(rawInput) : {};
      if (parsed && typeof parsed === 'object') input = parsed as CodexHookInput;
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
