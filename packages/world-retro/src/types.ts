import type { StepCategory } from '@agent-city/spec';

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
  /** Model reported by the agent (claude-opus-4-1, gpt-5…), shown next to its name. */
  model?: string;
  /** Last tool calls, oldest first: what the console under the town shows. */
  recent?: RecentStep[];
};

export type RecentStep = { action: string; target?: string; status: 'running' | 'ok' | 'error' | 'blocked' | 'cancelled' };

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
