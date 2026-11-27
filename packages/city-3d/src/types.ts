import type { StepCategory } from '@agentcity/spec';

export type CityAgentStatus = 'idle' | 'working' | 'waiting' | 'blocked' | 'error';

/** Minimal input for the city, derived only from @agentcity/spec. */
export type CityAgent = {
  id: string;
  role?: string;
  tool: string;
  sessionId: string;
  status: CityAgentStatus;
  category?: StepCategory;
  target?: string;
  parentId?: string;
};

export type CityLang = 'es' | 'en';

export type CityProps = {
  agents: CityAgent[];
  pendingApprovals?: number;
  lang?: CityLang;
  onSelectAgent?(id: string): void;
  selectedAgentId?: string;
};
