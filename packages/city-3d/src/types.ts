import type { CityTheme, CityThemeInput, ThemeId } from './theme.js';
import type { StepCategory } from '@agentcity/spec';

export type CityAgentStatus = 'idle' | 'working' | 'waiting' | 'blocked' | 'error';

/** Minimal input for the city, derived only from @agentcity/spec. */
export type CityAgent = {
  id: string;
  role?: string;
  tool: string;
  sessionId: string;
  /** Teammate handle when this agent comes from a teammate's engine (team city). */
  peer?: string;
  status: CityAgentStatus;
  category?: StepCategory;
  target?: string;
  parentId?: string;
  /** Raw tool/action name of the current or last step (Read, Edit, Bash...). Used for speech bubbles. */
  action?: string;
  /** Result of the most recent finished step. `ok` makes the avatar jump for joy when it becomes idle. */
  lastStatus?: 'ok' | 'error' | 'blocked';
  /** ISO timestamp of the current step's start. */
  startedAt?: string;
};

export type CityLang = 'es' | 'en';

export type CityTimeOfDay = 'auto' | 'day' | 'night';

export type CityProps = {
  agents: CityAgent[];
  pendingApprovals?: number;
  lang?: CityLang;
  onSelectAgent?(id: string): void;
  selectedAgentId?: string;
  /** Camera follows this agent smoothly (focus mode). Without it, the selected agent can be followed with the in-scene button. */
  focusAgentId?: string;
  /** Lighting: `auto` (default) follows the local clock, `day` or `night` force it. */
  timeOfDay?: CityTimeOfDay;
  /** Shows a small overlay with draw calls, triangles and rendered fps (for measuring; off by default). */
  debugStats?: boolean;
  /** City theme: a built-in id (`pueblo`, `neon`, `isla`, `invierno`), a registered id or a theme object. Unknown = `pueblo`. */
  theme?: CityTheme | CityThemeInput | ThemeId | (string & {});
  /** `auto` (default) picks `saver` on weak GPUs or low battery; `saver` = dpr 1, no antialias, no clouds/footprints/particles, 30 fps cap. */
  quality?: 'auto' | 'high' | 'saver';
};
