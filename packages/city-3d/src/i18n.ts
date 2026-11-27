import type { StepCategory } from '@agentcity/spec';
import type { CityAgentStatus, CityLang } from './types.js';

export type CityMessages = {
  stations: Record<StepCategory, string>;
  tower: string;
  plaza: string;
  status: Record<CityAgentStatus, string>;
  pending: (n: number) => string;
  ariaLabel: string;
  subagent: string;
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
  },
};

export function messages(lang: CityLang | undefined): CityMessages {
  return MESSAGES[lang ?? 'es'] ?? MESSAGES.es;
}
