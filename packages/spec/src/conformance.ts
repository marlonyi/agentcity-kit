import { parseEvent, type AgentEvent } from './schema.js';
import { redactSecrets } from './secrets.js';

/**
 * Conformance kit for the AgentCity event specification (open standard).
 *
 * Any producer (adapter, SDK, third-party tool) can record what it emits and check it:
 *   errors   = the contract is broken (consumers may reject or mis-handle these events)
 *   warnings = allowed by the schema but against the spec's guidance
 */
export type ConformanceRule =
  | 'schema' | 'duplicate-id' | 'secret' | 'reserved-peer'
  | 'time-order' | 'end-without-start' | 'session-start' | 'json';
export type ConformanceIssue = { index: number; rule: ConformanceRule; level: 'error' | 'warning'; message: string };
export type ConformanceReport = { ok: boolean; events: number; errors: number; warnings: number; issues: ConformanceIssue[] };

const MAX_ISSUES = 1_000;

/** Parses JSON Lines (one event per line) or a JSON array. Unparseable lines become `json` errors. */
export function parseEventStream(text: string): { items: unknown[]; issues: ConformanceIssue[] } {
  const trimmed = text.trim();
  if (trimmed.startsWith('[')) {
    try {
      const v: unknown = JSON.parse(trimmed);
      if (Array.isArray(v)) return { items: v, issues: [] };
    } catch { /* fall through to JSON Lines */ }
  }
  const items: unknown[] = [];
  const issues: ConformanceIssue[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { items.push(JSON.parse(line)); } catch {
      issues.push({ index: items.length, rule: 'json', level: 'error', message: 'line is not valid JSON' });
      items.push(undefined);
    }
  }
  return { items, issues };
}

export function checkEvents(items: unknown[], pre: ConformanceIssue[] = []): ConformanceReport {
  const issues: ConformanceIssue[] = [...pre];
  const add = (index: number, rule: ConformanceRule, level: 'error' | 'warning', message: string): void => {
    if (issues.length < MAX_ISSUES) issues.push({ index, rule, level, message });
  };
  const ids = new Set<string>();
  const lastTs = new Map<string, string>();
  const started = new Set<string>();
  const openSteps = new Map<string, number>();
  const seenSession = new Set<string>();

  items.forEach((raw, index) => {
    if (raw === undefined) return; // already reported as `json`
    const r = parseEvent(raw);
    if (!r.ok) { add(index, 'schema', 'error', r.error); return; }
    const ev: AgentEvent = r.event;

    if (ids.has(ev.id)) add(index, 'duplicate-id', 'error', `id ${ev.id} was already used`);
    ids.add(ev.id);

    const json = JSON.stringify(raw);
    if (redactSecrets(json) !== json) add(index, 'secret', 'error', 'contains something that looks like a token, key or secret: redact before emitting (principle 7)');

    if (ev.peer || ev.session.id.startsWith('peer:') || ev.agent.id.startsWith('peer:')) {
      add(index, 'reserved-peer', 'error', '`peer` and the `peer:` id prefix are reserved for events received from a teammate\'s engine');
    }

    const sid = ev.session.id;
    const prev = lastTs.get(sid);
    if (prev && Date.parse(ev.ts) < Date.parse(prev)) add(index, 'time-order', 'warning', `ts goes back in time within session ${sid}`);
    if (!prev || Date.parse(ev.ts) >= Date.parse(prev)) lastTs.set(sid, ev.ts);

    if (!seenSession.has(sid)) {
      seenSession.add(sid);
      if (ev.kind !== 'session.start') add(index, 'session-start', 'warning', `first event of session ${sid} is ${ev.kind}, not session.start`);
    }
    if (ev.kind === 'session.start') started.add(sid);

    const key = `${sid}\u0000${ev.agent.id}`;
    if (ev.kind === 'step.start') openSteps.set(key, (openSteps.get(key) ?? 0) + 1);
    if (ev.kind === 'step.end') {
      const n = openSteps.get(key) ?? 0;
      if (n === 0) add(index, 'end-without-start', 'warning', `step.end without a previous step.start for agent ${ev.agent.id}`);
      else openSteps.set(key, n - 1);
    }
  });

  const errors = issues.filter((i) => i.level === 'error').length;
  return { ok: errors === 0, events: items.length, errors, warnings: issues.length - errors, issues };
}

/** Convenience: check a JSON Lines or JSON array document. */
export function checkEventStream(text: string): ConformanceReport {
  const { items, issues } = parseEventStream(text);
  return checkEvents(items, issues);
}
