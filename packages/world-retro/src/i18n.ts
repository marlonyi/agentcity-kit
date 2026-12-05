import { redactSecrets, type StepCategory } from '@agent-city/spec';
import type { WorldAgent, WorldAgentStatus, WorldLang } from './types.js';
import { stationForCategory } from './map.js';

export type WorldMessages = {
  houses: Record<StepCategory, string>;
  tower: string;
  plaza: string;
  status: Record<WorldAgentStatus, string>;
  pending: (n: number) => string;
  summary: (agents: number) => string;
  ariaLabel: string;
  agentList: string;
  subagent: string;
  verbs: Record<StepCategory, string>;
  bubbleWaiting: string; bubbleBlocked: string; bubbleError: string;
  waiting: string; blocked: string; error: string; done: string; doneError: string; idle: string;
};

export const MESSAGES: Record<WorldLang, WorldMessages> = {
  es: {
    houses: {
      search: 'Biblioteca', read: 'Archivo', write: 'Taller', execute: 'Fábrica', test: 'Gimnasio de pruebas',
      plan: 'Casa de mapas', communicate: 'Oficina de correos', other: 'Casa de oficios',
    },
    tower: 'Centro de control',
    plaza: 'Plaza',
    status: { idle: 'descansando', working: 'trabajando', waiting: 'esperando aprobación', blocked: 'bloqueado', error: 'error' },
    pending: (n) => (n === 1 ? '¡1 aprobación pendiente!' : `¡${n} aprobaciones pendientes!`),
    summary: (n) => (n === 0 ? 'El pueblo está en calma. Ningún agente activo.' : n === 1 ? '1 agente en el pueblo.' : `${n} agentes en el pueblo.`),
    ariaLabel: 'Pueblo retro de agentes',
    agentList: 'Agentes del pueblo',
    subagent: 'subagente',
    verbs: {
      search: 'Buscando', read: 'Leyendo', write: 'Escribiendo', execute: 'Ejecutando', test: 'Probando',
      plan: 'Planificando', communicate: 'Hablando con', other: 'Trabajando en',
    },
    bubbleWaiting: '¿Apruebas?', bubbleBlocked: 'Bloqueado', bubbleError: '¡Falló!',
    waiting: '¡Necesito tu aprobación!', blocked: 'Una política me cerró el paso.', error: '¡Vaya! Algo falló…',
    done: '¡Misión cumplida!', doneError: 'Falló… lo reviso.', idle: 'Descansando en la plaza.',
  },
  en: {
    houses: {
      search: 'Library', read: 'Archive', write: 'Workshop', execute: 'Factory', test: 'Test gym',
      plan: 'Map house', communicate: 'Post office', other: 'Odd-jobs house',
    },
    tower: 'Control centre',
    plaza: 'Plaza',
    status: { idle: 'resting', working: 'working', waiting: 'waiting for approval', blocked: 'blocked', error: 'error' },
    pending: (n) => (n === 1 ? '1 approval pending!' : `${n} approvals pending!`),
    summary: (n) => (n === 0 ? 'The town is quiet. No active agents.' : n === 1 ? '1 agent in town.' : `${n} agents in town.`),
    ariaLabel: 'Retro town of agents',
    agentList: 'Agents in town',
    subagent: 'subagent',
    verbs: {
      search: 'Searching', read: 'Reading', write: 'Writing', execute: 'Running', test: 'Testing',
      plan: 'Planning', communicate: 'Talking to', other: 'Working on',
    },
    bubbleWaiting: 'Approve?', bubbleBlocked: 'Blocked', bubbleError: 'Failed!',
    waiting: 'I need your approval!', blocked: 'A policy blocked my way.', error: 'Oops! Something failed…',
    done: 'Mission complete!', doneError: 'It failed… checking.', idle: 'Resting at the plaza.',
  },
};

export function messages(lang: WorldLang | undefined): WorldMessages {
  return MESSAGES[lang === 'en' ? 'en' : 'es'];
}

/** Last path segment or a trimmed target, never longer than `max`. */
export function shortTarget(target: string | undefined, max = 28): string {
  if (!target) return '';
  const t = redactSecrets(target).trim();
  const seg = /[\\/]/.test(t) && !/\s/.test(t) ? t.split(/[\\/]/).filter(Boolean).pop() ?? t : t;
  return seg.length > max ? `${seg.slice(0, max - 1)}…` : seg;
}

const TOOL_NAMES: Record<string, string> = {
  'claude-code': 'Claude Code', cursor: 'Cursor', codex: 'Codex', gemini: 'Gemini', 'gemini-cli': 'Gemini',
  mcp: 'MCP', proxy: 'Proxy', sdk: 'SDK', langgraph: 'LangGraph', crewai: 'CrewAI',
};
/** Subagents installed by `agentcity models on` and the model each one runs on. */
const TEAM_ROLES: Record<string, { name: string; model: string }> = {
  'agentcity-lector': { name: 'lector', model: 'Haiku' },
  'agentcity-trabajador': { name: 'trabajador', model: 'Sonnet' },
};

/** Short model label: claude-opus-4-1 -> Opus, gpt-5-mini -> gpt-5-mini. */
export function modelLabel(model: string | undefined): string | undefined {
  if (!model) return undefined;
  const m = model.toLowerCase();
  for (const k of ['opus', 'sonnet', 'haiku', 'fable']) if (m.includes(k)) return k[0]!.toUpperCase() + k.slice(1);
  return model.replace(/^(?:anthropic|openai|google)[/.]/i, '').slice(0, 14);
}

/**
 * Display name, as people say it: "Claude Code · Opus" for a main agent, "trabajador · Sonnet" for a subagent,
 * teammates prefixed with their handle. Secrets are filtered (principle 7).
 */
export function agentName(a: Pick<WorldAgent, 'role' | 'tool' | 'peer' | 'parentId' | 'model'>, lang?: WorldLang): string {
  const team = a.role ? TEAM_ROLES[a.role] : undefined;
  const tool = TOOL_NAMES[a.tool] ?? a.tool;
  const who = team?.name ?? (a.role && a.role !== 'main' ? a.role : a.parentId ? messages(lang).subagent : tool) ?? 'agent';
  const model = modelLabel(a.model) ?? team?.model;
  const base = model ? `${who} · ${model}` : who;
  return redactSecrets(a.peer ? `${a.peer}: ${base}` : base).slice(0, 28);
}

/** Text of the bubble over the character: what it is doing right now, terminal style ("Leyendo README.md"). */
export function bubbleText(a: WorldAgent, lang?: WorldLang, max = 26): string | undefined {
  const m = messages(lang);
  if (a.status === 'idle') return undefined;
  if (a.status === 'waiting') return `${m.bubbleWaiting} ${shortTarget(a.target, max - 10)}`.trim();
  if (a.status === 'blocked') return m.bubbleBlocked;
  if (a.status === 'error') return m.bubbleError;
  const cat = stationForCategory(a.category);
  const target = shortTarget(a.target, Math.max(8, max - m.verbs[cat].length - 1));
  return target ? `${m.verbs[cat]} ${target}` : `${m.verbs[cat]}…`;
}

/** One console line per tool call, like the agent's terminal: "> Read README.md  ✓". */
export function consoleLine(r: { action: string; target?: string; status: string }, max = 44): string {
  const mark = r.status === 'ok' ? '✓' : r.status === 'error' ? '✗' : r.status === 'blocked' ? '⊘' : r.status === 'cancelled' ? '–' : '…';
  const body = `${r.action}${r.target ? ` ${shortTarget(r.target, max - r.action.length - 6)}` : ''}`;
  return `> ${body}  ${mark}`;
}

/** What the agent says in the dialogue box. Always secret-free. */
export function dialogueText(a: WorldAgent, lang?: WorldLang): string {
  const m = messages(lang);
  switch (a.status) {
    case 'waiting': return m.waiting;
    case 'blocked': return m.blocked;
    case 'error': return m.error;
    case 'idle': return a.lastStatus === 'ok' ? m.done : a.lastStatus === 'error' ? m.doneError : m.idle;
    default: {
      const cat = stationForCategory(a.category);
      const target = shortTarget(a.target);
      const where = m.houses[cat];
      return target ? `${m.verbs[cat]} ${target} (${where})` : `${m.verbs[cat]}… (${where})`;
    }
  }
}
