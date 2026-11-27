import { ulid } from 'ulid';
import { SPEC_VERSION, type AgentEvent, type EventKind, type StepCategory } from './schema.js';
import { redactDeep } from './secrets.js';

export type NewEvent = Omit<AgentEvent, 'v' | 'id' | 'ts' | 'kind'> & {
  kind: EventKind | (string & {});
  id?: string;
  ts?: string;
};

/** Creates a spec-compliant event with id/ts, truncated summary and secrets removed. */
export function createEvent(e: NewEvent): AgentEvent {
  const ev = { v: SPEC_VERSION, id: e.id ?? ulid(), ts: e.ts ?? new Date().toISOString(), ...e } as AgentEvent;
  if (ev.step?.summary && ev.step.summary.length > 200) ev.step = { ...ev.step, summary: ev.step.summary.slice(0, 199) + '…' };
  return redactDeep(ev);
}

export const newId = (): string => ulid();

/** Maps common tool names (any provider) to a spec category. */
export function categorize(action: string): StepCategory {
  const a = action.toLowerCase();
  if (/test/.test(a)) return 'test';
  if (/^(grep|glob|find|ls|list|codebase_search|file_search)/.test(a) || a.includes('search')) return 'search';
  if (/^(read|view|cat|webfetch|fetch|notebookread|open)/.test(a)) return 'read';
  if (/^(write|edit|multiedit|notebookedit|create|apply_patch|patch|delete|str_replace|replace)/.test(a)) return 'write';
  if (/^(bash|shell|powershell|exec|run|terminal|command)/.test(a)) return 'execute';
  if (/(todo|plan)/.test(a)) return 'plan';
  if (/^(task|agent|sendmessage|ask|notify|message)/.test(a)) return 'communicate';
  return 'other';
}
