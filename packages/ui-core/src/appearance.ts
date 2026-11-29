import type { AgentCityState, CityQuality, TimeOfDay } from './state.js';

/** Appearance settings of the city (theme, 3D quality, time of day). */
export type Appearance = Pick<AgentCityState, 'cityTheme' | 'cityQuality' | 'timeOfDay'>;

export const APPEARANCE_STORAGE_KEY = 'agentcity.appearance';
export const BUILTIN_CITY_THEMES = ['pueblo', 'neon', 'isla', 'invierno'] as const;
export const CITY_QUALITIES: readonly CityQuality[] = ['auto', 'high', 'saver'];
export const TIMES_OF_DAY: readonly TimeOfDay[] = ['auto', 'day', 'night'];

const THEME_ID = /^[a-z0-9][a-z0-9-]{0,40}$/;

/** Keeps only valid fields (theme ids are slugs; unknown ids are fine: the city falls back to `pueblo`). */
export function sanitizeAppearance(input: unknown): Partial<Appearance> {
  if (!input || typeof input !== 'object') return {};
  const a = input as Record<string, unknown>;
  const out: Partial<Appearance> = {};
  if (typeof a.cityTheme === 'string' && THEME_ID.test(a.cityTheme)) out.cityTheme = a.cityTheme;
  if (CITY_QUALITIES.includes(a.cityQuality as CityQuality)) out.cityQuality = a.cityQuality as CityQuality;
  if (TIMES_OF_DAY.includes(a.timeOfDay as TimeOfDay)) out.timeOfDay = a.timeOfDay as TimeOfDay;
  return out;
}

type KV = Pick<Storage, 'getItem' | 'setItem'>;
const defaultStorage = (): KV | undefined => {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; }
};

/** Reads saved appearance; never throws (private mode, corrupt JSON...). */
export function loadAppearance(storage: KV | undefined = defaultStorage()): Partial<Appearance> {
  try {
    const raw = storage?.getItem(APPEARANCE_STORAGE_KEY);
    return raw ? sanitizeAppearance(JSON.parse(raw)) : {};
  } catch { return {}; }
}

export function saveAppearance(a: Appearance, storage: KV | undefined = defaultStorage()): void {
  try { storage?.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(sanitizeAppearance(a))); } catch { /* storage full or blocked */ }
}

/**
 * Loads saved appearance into the store and saves every later change. Returns the unsubscribe function.
 * `override` (e.g. from ?cityTheme= in the URL) wins over the saved values for this visit without being saved.
 */
export function persistAppearance(
  store: { getState(): Appearance & { setAppearance(a: Partial<Appearance>): void }; subscribe(f: (s: Appearance, p: Appearance) => void): () => void },
  override: Partial<Appearance> | Record<string, unknown> = {}, storage: KV | undefined = defaultStorage(),
): () => void {
  store.getState().setAppearance({ ...loadAppearance(storage), ...sanitizeAppearance(override) });
  return store.subscribe((s, p) => {
    if (s.cityTheme !== p.cityTheme || s.cityQuality !== p.cityQuality || s.timeOfDay !== p.timeOfDay) {
      saveAppearance({ cityTheme: s.cityTheme, cityQuality: s.cityQuality, timeOfDay: s.timeOfDay }, storage);
    }
  });
}
