import type { AgentEvent, Checkpoint, FileChange, HealthResponse, IntegrationStatus, Lesson, PendingApproval, SessionSummary } from '@agent-city/spec';

export type ConnectionStatus = 'connecting' | 'open' | 'closed';
export type Lang = 'es' | 'en';

export type ConnectionState = {
  status: ConnectionStatus;
  url?: string;
  /** Consecutive failed attempts (resets on open). */
  attempts: number;
  /** Delay before the next reconnection attempt, if scheduled. */
  retryInMs?: number;
  demo?: boolean;
};

export type AgentCityState = {
  connection: ConnectionState;
  health?: HealthResponse;
  sessions: Record<string, SessionSummary>;
  /** Events per session, sorted by ts, capped at MAX_EVENTS_PER_SESSION. */
  events: Record<string, AgentEvent[]>;
  approvals: Record<string, PendingApproval>;
  selectedSessionId?: string;
  /** true = the selection follows the session with the newest live activity; false once the user picks one. */
  followLive: boolean;
  /** Replay cursor: index (inclusive) into the selected session events; null = live. */
  cursor: number | null;
  lang: Lang;
  /** Lessons as returned by GET /lessons (last query). */
  lessons: Lesson[];
  lessonsStatus: 'idle' | 'loading' | 'ready' | 'error';
  /** Replay playback (drives `cursor` through createReplayPlayer). */
  playback: PlaybackState;
  /** GET /sessions/:id/files per session. */
  files: Record<string, FileChange[]>;
  filesStatus: Record<string, LoadStatus>;
  /** GET /sessions/:id/checkpoints per session (oldest first). */
  checkpoints: Record<string, Checkpoint[]>;
  /** GET /integrations (all opt-in, off by default). */
  integrations: IntegrationStatus[];
  integrationsStatus: LoadStatus;
  /** Focus = one session, main agent large; city = every session at once. */
  viewMode: ViewMode;
  /** Agent the user picked to follow (focus mode, 3D camera). */
  focusAgentId?: string;
  /** Appearance (persisted in localStorage by the web app): city theme id, 3D quality and time of day. */
  cityTheme: string;
  cityQuality: CityQuality;
  timeOfDay: TimeOfDay;
  /** City themes from installed marketplace packs (GET /themes). The 3D view validates them before use. */
  customThemes: CustomTheme[];
};

/** A theme pack's theme as received from the engine: only id and name are checked here. */
export type CustomTheme = { id: string; name: { es: string; en: string } } & Record<string, unknown>;

export type CityQuality = 'auto' | 'high' | 'saver';
export type TimeOfDay = 'auto' | 'day' | 'night';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';
export type ViewMode = 'focus' | 'city';

export type PlaybackSpeed = 1 | 2 | 4;
export const PLAYBACK_SPEEDS: PlaybackSpeed[] = [1, 2, 4];
export type PlaybackState = { playing: boolean; speed: PlaybackSpeed };

export const MAX_EVENTS_PER_SESSION = 5000;

export function initialState(lang: Lang = 'es'): AgentCityState {
  return { connection: { status: 'closed', attempts: 0 }, sessions: {}, events: {}, approvals: {}, followLive: true, cursor: null, lang, lessons: [], lessonsStatus: 'idle', playback: { playing: false, speed: 1 },
    files: {}, filesStatus: {}, checkpoints: {}, integrations: [], integrationsStatus: 'idle', viewMode: 'focus',
    cityTheme: 'pueblo', cityQuality: 'auto', timeOfDay: 'auto', customThemes: [] };
}
