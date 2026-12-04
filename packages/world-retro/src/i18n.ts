import { redactSecrets, type StepCategory } from '@agentcity/spec';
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

/** Display name: role or tool, plus teammate handle. Secrets are filtered (principle 7). */
export function agentName(a: Pick<WorldAgent, 'role' | 'tool' | 'peer' | 'parentId'>, lang?: WorldLang): string {
  const base = a.role || a.tool || (a.parentId ? messages(lang).subagent : 'agent');
  return redactSecrets(a.peer ? `${base}@${a.peer}` : base).slice(0, 24);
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
