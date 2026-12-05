import type { AgentEvent } from '@agent-city/spec';

type AnyValue = { stringValue: string } | { intValue: string } | { doubleValue: number } | { boolValue: boolean };
export type OtlpAttribute = { key: string; value: AnyValue };
export type OtlpSpan = {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: number;
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  attributes: OtlpAttribute[];
  status: { code: number; message?: string };
};
export type OtlpTracesPayload = {
  resourceSpans: Array<{
    resource: { attributes: OtlpAttribute[] };
    scopeSpans: Array<{ scope: { name: string; version: string }; spans: OtlpSpan[] }>;
  }>;
};

const SPAN_KIND_INTERNAL = 1;
const STATUS_UNSET = 0;
const STATUS_OK = 1;
const STATUS_ERROR = 2;

/** Deterministic hex id (FNV-1a), stable across runs, no crypto dependency. */
function hex(input: string, len: number): string {
  let out = '';
  let seed = 0;
  while (out.length < len) {
    let h = 0x811c9dc5 ^ seed;
    for (let i = 0; i < input.length; i++) { h ^= input.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    out += (h >>> 0).toString(16).padStart(8, '0');
    seed++;
  }
  out = out.slice(0, len);
  return /^0+$/.test(out) ? '1'.padStart(len, '0') : out;
}

function attr(key: string, v: string | number | boolean | undefined): OtlpAttribute[] {
  if (v === undefined) return [];
  if (typeof v === 'string') return [{ key, value: { stringValue: v } }];
  if (typeof v === 'boolean') return [{ key, value: { boolValue: v } }];
  return [{ key, value: Number.isInteger(v) ? { intValue: String(v) } : { doubleValue: v } }];
}

const nanos = (ms: number): string => (BigInt(Math.round(ms)) * 1_000_000n).toString();

function operation(e: AgentEvent): string {
  if (e.kind.startsWith('session.')) return 'invoke_agent';
  if (e.kind.startsWith('step.') || e.kind.startsWith('approval.')) return 'execute_tool';
  return e.kind;
}

/** Maps AgentEvents to OTLP JSON spans using OpenTelemetry GenAI semantic conventions (gen_ai.*). */
export function toOtelSpans(events: AgentEvent[], serviceName = 'agentcity'): OtlpTracesPayload {
  const spans: OtlpSpan[] = [];
  const sessionStart = new Map<string, AgentEvent>();
  const stepStart = new Map<string, AgentEvent>();
  const sessionSpanId = (sid: string) => hex(`session:${sid}`, 16);

  const common = (e: AgentEvent): OtlpAttribute[] => [
    ...attr('gen_ai.system', e.source.tool),
    ...attr('gen_ai.operation.name', operation(e)),
    ...attr('gen_ai.agent.id', e.agent.id),
    ...attr('gen_ai.agent.name', e.agent.role),
    ...attr('gen_ai.request.model', e.agent.model),
    ...attr('gen_ai.conversation.id', e.session.id),
    ...attr('agentcity.event.kind', e.kind),
    ...attr('agentcity.project', e.session.project),
  ];

  const push = (e: AgentEvent, name: string, startMs: number, endMs: number, extra: OtlpAttribute[], status: OtlpSpan['status'], isRoot = false) => {
    spans.push({
      traceId: hex(`trace:${e.session.id}`, 32),
      spanId: isRoot ? sessionSpanId(e.session.id) : hex(`span:${e.id}`, 16),
      ...(isRoot ? {} : { parentSpanId: sessionSpanId(e.session.id) }),
      name,
      kind: SPAN_KIND_INTERNAL,
      startTimeUnixNano: nanos(startMs),
      endTimeUnixNano: nanos(Math.max(endMs, startMs)),
      attributes: [...common(e), ...extra],
      status,
    });
  };

  for (const e of events) {
    const t = Date.parse(e.ts);
    const stepKey = (e.step as { id?: string } | undefined)?.id ?? `${e.session.id}:${e.agent.id}:${e.step?.action}`;
    switch (e.kind) {
      case 'session.start':
        sessionStart.set(e.session.id, e);
        break;
      case 'session.end': {
        const s = sessionStart.get(e.session.id);
        push(e, `invoke_agent ${e.agent.role ?? e.agent.id}`, s ? Date.parse(s.ts) : t, t, [], { code: STATUS_UNSET }, true);
        sessionStart.delete(e.session.id);
        break;
      }
      case 'step.start':
        stepStart.set(stepKey, e);
        break;
      case 'step.end': {
        const s = stepStart.get(stepKey);
        stepStart.delete(stepKey);
        const st = e.step;
        if (!st) break;
        const start = s ? Date.parse(s.ts) : t - (st.durationMs ?? 0);
        const status = st.status === 'ok'
          ? { code: STATUS_OK }
          : st.status ? { code: STATUS_ERROR, ...(st.summary ? { message: st.summary } : {}) } : { code: STATUS_UNSET };
        push(e, `execute_tool ${st.action}`, start, t, [
          ...attr('gen_ai.tool.name', st.action),
          ...attr('gen_ai.tool.type', 'function'),
          ...attr('agentcity.step.category', st.category),
          ...attr('agentcity.step.target', st.target),
          ...attr('agentcity.step.status', st.status),
          ...attr('agentcity.step.cost_usd', st.costUsd),
        ], status);
        break;
      }
      default: {
        const extra: OtlpAttribute[] = [];
        if (e.step) extra.push(...attr('gen_ai.tool.name', e.step.action));
        if (e.approval) extra.push(...attr('agentcity.approval.decision', e.approval.decision));
        push(e, e.kind, t, t, extra, { code: STATUS_UNSET });
      }
    }
  }
  // Sessions without session.end still get a root span.
  for (const s of sessionStart.values()) {
    push(s, `invoke_agent ${s.agent.role ?? s.agent.id}`, Date.parse(s.ts), Date.parse(s.ts), [], { code: STATUS_UNSET }, true);
  }

  return {
    resourceSpans: [{
      resource: { attributes: attr('service.name', serviceName) },
      scopeSpans: [{ scope: { name: '@agent-city/sdk', version: '0.1.0' }, spans }],
    }],
  };
}

/**
 * Sends events as OTLP/HTTP JSON to `endpoint` (e.g. http://localhost:4318/v1/traces).
 * Opt-in only: never called automatically (local-first principle). Never throws.
 */
export async function exportOtlp(
  events: AgentEvent[],
  endpoint: string,
  opts: { headers?: Record<string, string>; timeoutMs?: number; fetch?: typeof fetch } = {},
): Promise<{ ok: boolean; status?: number; error?: string }> {
  try {
    const res = await (opts.fetch ?? fetch)(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...opts.headers },
      body: JSON.stringify(toOtelSpans(events)),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 5000),
    });
    return { ok: res.ok, status: res.status };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
