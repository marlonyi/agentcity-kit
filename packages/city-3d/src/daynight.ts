import type { CityTimeOfDay } from './types.js';

/** 0 = full day, 1 = full night. Pure; `auto` uses the given local hour (0..24, fractional) with 2 h dawn/dusk fades. */
export function nightness(mode: CityTimeOfDay, hour: number): number {
  if (mode === 'day') return 0;
  if (mode === 'night') return 1;
  const h = ((hour % 24) + 24) % 24;
  if (h >= 8 && h <= 18) return 0;
  if (h <= 6 || h >= 20) return 1;
  return h < 8 ? (8 - h) / 2 : (h - 18) / 2;
}
