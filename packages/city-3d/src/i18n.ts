import type { StepCategory } from '@agentcity/spec';
import type { CityAgentStatus, CityLang } from './types.js';
import type { RoleKind } from './style.js';

export type CityMessages = {
  stations: Record<StepCategory, string>;
  tower: string;
  plaza: string;
  status: Record<CityAgentStatus, string>;
  pending: (n: number) => string;
  ariaLabel: string;
  subagent: string;
  follow: string;
  overview: string;
  says: string;
  roles: Record<RoleKind, string>;
  stats: { calls: string; triangles: string; fps: string };
};

export const MESSAGES: Record<CityLang, CityMessages> = {
  es: {
    stations: {
      search: 'Biblioteca', read: 'Archivo', write: 'Taller', execute: 'Fábrica', test: 'Laboratorio',
      plan: 'Torre de planos', communicate: 'Antena', other: 'Estación genérica',
    },
    tower: 'Torre de control',
    plaza: 'Plaza',
    status: { idle: 'inactivo', working: 'trabajando', waiting: 'esperando aprobación', blocked: 'bloqueado', error: 'error' },
    pending: (n) => (n === 1 ? '1 aprobación pendiente' : `${n} aprobaciones pendientes`),
    ariaLabel: 'Ciudad 3D de agentes',
    subagent: 'subagente',
    follow: 'Seguir agente',
    stats: { calls: 'llamadas de dibujo', triangles: 'triángulos', fps: 'fotogramas/s' },
    overview: 'Ver ciudad',
    says: 'dice',
    roles: { director: 'director', coder: 'programador', tester: 'tester', reviewer: 'revisor', researcher: 'investigador' },
  },
  en: {
    stations: {
      search: 'Library', read: 'Archive', write: 'Workshop', execute: 'Factory', test: 'Lab',
      plan: 'Blueprint tower', communicate: 'Antenna', other: 'Generic station',
    },
    tower: 'Control tower',
    plaza: 'Plaza',
    status: { idle: 'idle', working: 'working', waiting: 'waiting for approval', blocked: 'blocked', error: 'error' },
    pending: (n) => (n === 1 ? '1 pending approval' : `${n} pending approvals`),
    ariaLabel: '3D city of agents',
    subagent: 'subagent',
    follow: 'Follow agent',
    stats: { calls: 'draw calls', triangles: 'triangles', fps: 'frames/s' },
    overview: 'City view',
    says: 'says',
    roles: { director: 'director', coder: 'coder', tester: 'tester', reviewer: 'reviewer', researcher: 'researcher' },
  },
};

export function messages(lang: CityLang | undefined): CityMessages {
  return MESSAGES[lang ?? 'es'] ?? MESSAGES.es;
}
