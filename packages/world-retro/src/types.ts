import type { StepCategory } from '@agentcity/spec';

export type WorldAgentStatus = 'idle' | 'working' | 'waiting' | 'blocked' | 'error';

/** Minimal input for the world. Same shape ui-core builds with `toCityAgents`. */
export type WorldAgent = {
  id: string;
  role?: string;
  tool: string;
  sessionId: string;
  /** Teammate handle when this agent comes from a teammate's engine. */
  peer?: string;
  status: WorldAgentStatus;
  category?: StepCategory;
  target?: string;
  parentId?: string;
  /** Raw tool/action name of the current or last step (Read, Edit, Bash...). */
  action?: string;
  lastStatus?: 'ok' | 'error' | 'blocked';
  startedAt?: string;
};

export type WorldLang = 'es' | 'en';
export type WorldTimeOfDay = 'auto' | 'day' | 'night';

export type RetroWorldProps = {
  agents: WorldAgent[];
  pendingApprovals?: number;
  lang?: WorldLang;
  onSelectAgent?(id: string): void;
  selectedAgentId?: string;
  /** Agent whose dialogue is shown when nothing is selected (focus mode). */
  focusAgentId?: string;
  /** `auto` follows the local clock; `night` uses a darker palette. */
  timeOfDay?: WorldTimeOfDay;
};
