import { redactSecrets, type StepCategory } from '@agentcity/spec';
import type { CityAgent, CityLang } from './types.js';
import { stationForCategory } from './stations.js';

/** Max characters of a speech bubble (including the verb). */
export const BUBBLE_MAX = 42;

type Verb = 'read' | 'edit' | 'write' | 'run' | 'search' | 'fetch' | 'test' | 'plan' | 'talk' | 'work';

const VERBS: Record<CityLang, Record<Verb, string>> = {
  es: {
    read: 'Leyendo', edit: 'Editando', write: 'Escribiendo', run: 'Ejecutando', search: 'Buscando',
    fetch: 'Consultando', test: 'Probando', plan: 'Planificando', talk: 'Hablando con', work: 'Trabajando en',
  },
  en: {
    read: 'Reading', edit: 'Editing', write: 'Writing', run: 'Running', search: 'Searching',
    fetch: 'Fetching', test: 'Testing', plan: 'Planning', talk: 'Talking to', work: 'Working on',
  },
};

const BARE: Record<CityLang, Record<Verb, string>> = {
  es: {
    read: 'Leyendo…', edit: 'Editando…', write: 'Escribiendo…', run: 'Ejecutando…', search: 'Buscando…',
    fetch: 'Consultando…', test: 'Probando…', plan: 'Planificando…', talk: 'Comunicando…', work: 'Trabajando…',
  },
  en: {
    read: 'Reading…', edit: 'Editing…', write: 'Writing…', run: 'Running…', search: 'Searching…',
    fetch: 'Fetching…', test: 'Testing…', plan: 'Planning…', talk: 'Talking…', work: 'Working…',
  },
};

const STATUS_TEXT: Record<CityLang, { waiting: string; blocked: string; error: string; done: string; doneError: string }> = {
  es: { waiting: 'Necesito aprobación', blocked: 'Bloqueado por política', error: 'Vaya, algo falló', done: '¡Hecho!', doneError: 'Falló, reviso…' },
  en: { waiting: 'Need approval', blocked: 'Blocked by policy', error: 'Oops, something failed', done: 'Done!', doneError: 'Failed, checking…' },
};

const CATEGORY_VERB: Record<StepCategory, Verb> = {
  search: 'search', read: 'read', write: 'edit', execute: 'run', test: 'test', plan: 'plan', communicate: 'talk', other: 'work',
};

function verbFor(action: string | undefined, category: StepCategory): Verb {
  const a = (action ?? '').toLowerCase();
  if (a) {
    if (/^(grep|glob|find|search|codebase_search|file_search|websearch)/.test(a)) return 'search';
    if (/^(webfetch|fetch|http|curl)/.test(a)) return 'fetch';
    if (/^(read|view|cat|open|notebookread)/.test(a)) return 'read';
    if (/^(write|create)/.test(a)) return 'write';
    if (/^(edit|multiedit|notebookedit|apply_patch|patch|str_replace|replace)/.test(a)) return 'edit';
    if (/^(bash|shell|powershell|exec|run|terminal|command)/.test(a)) return 'run';
    if (/test/.test(a)) return 'test';
    if (/(todo|plan)/.test(a)) return 'plan';
    if (/^(task|agent|sendmessage|ask|notify|message)/.test(a)) return 'talk';
  }
  return CATEGORY_VERB[category];
}

const clip = (s: string, max: number): string => (s.length > max ? s.slice(0, Math.max(1, max - 1)) + '…' : s);

/** Shortens a file path to its last two segments (src/cart.ts). */
function shortPath(p: string): string {
  const parts = p.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts.slice(-2).join('/') || p;
}

const looksLikePath = (t: string): boolean => !/\s/.test(t) && (/[\\/]/.test(t) || /\.[a-z0-9]{1,6}$/i.test(t));

/** Human-readable object of the action: quoted query, short path or clipped command. Secrets are removed first. */
export function describeTarget(target: string | undefined, verb: Verb, room: number): string {
  if (!target) return '';
  const clean = redactSecrets(target).replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (verb === 'search') return `'${clip(clean, Math.max(4, room - 2))}'`;
  if (looksLikePath(clean)) return clip(shortPath(clean), room);
  return clip(clean, room);
}

/**
 * Speech bubble text for an agent, in human language ("Editando src/cart.ts", "Running npm test",
 * "Buscando 'rounding'"). Clipped to BUBBLE_MAX and redacted. Returns '' when the agent has nothing to say.
 */
export function bubbleText(agent: Pick<CityAgent, 'status' | 'category' | 'action' | 'target' | 'lastStatus'>, lang: CityLang = 'es'): string {
  const L: CityLang = lang === 'en' ? 'en' : 'es';
  const st = STATUS_TEXT[L];
  const category = stationForCategory(agent.category);
  const verb = verbFor(agent.action, category);
  const withTarget = (prefix: string): string => {
    const room = BUBBLE_MAX - prefix.length - 1;
    const t = describeTarget(agent.target, verb, room);
    return t ? `${prefix} ${t}` : '';
  };
  switch (agent.status) {
    case 'working': {
      const s = withTarget(VERBS[L][verb]);
      return clip(s || BARE[L][verb], BUBBLE_MAX);
    }
    case 'waiting': {
      const s = withTarget(`${st.waiting}:`);
      return clip(s || `${st.waiting}…`, BUBBLE_MAX);
    }
    case 'blocked':
      return st.blocked;
    case 'error':
      return st.error;
    case 'idle':
      return agent.lastStatus === 'ok' ? st.done : agent.lastStatus === 'error' ? st.doneError : '';
    default:
      return '';
  }
}
