import { describe, expect, it } from 'vitest';
import { APPEARANCE_STORAGE_KEY, createAgentCityStore, loadAppearance, persistAppearance, sanitizeAppearance } from '../src/index.js';

function mem(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, m };
}

describe('appearance', () => {
  it('defaults and sanitises', () => {
    const s = createAgentCityStore().getState();
    expect([s.cityTheme, s.cityQuality, s.timeOfDay]).toEqual(['pueblo', 'auto', 'auto']);
    expect(sanitizeAppearance({ cityTheme: 'neon', cityQuality: 'ultra', timeOfDay: 'night' })).toEqual({ cityTheme: 'neon', timeOfDay: 'night' });
    expect(sanitizeAppearance({ cityTheme: '<script>' })).toEqual({});
    expect(sanitizeAppearance(null)).toEqual({});
    s.setAppearance({ cityQuality: 'bogus' as 'auto' });
    expect(createAgentCityStore().getState().cityQuality).toBe('auto');
  });

  it('loads, applies overrides and saves changes; corrupt storage is ignored', () => {
    const storage = mem({ [APPEARANCE_STORAGE_KEY]: JSON.stringify({ cityTheme: 'isla', cityQuality: 'saver' }) });
    const store = createAgentCityStore();
    const off = persistAppearance(store, { timeOfDay: 'night' }, storage);
    expect(store.getState()).toMatchObject({ cityTheme: 'isla', cityQuality: 'saver', timeOfDay: 'night' });
    store.getState().setAppearance({ cityTheme: 'invierno' });
    expect(JSON.parse(storage.m.get(APPEARANCE_STORAGE_KEY)!)).toEqual({ cityTheme: 'invierno', cityQuality: 'saver', timeOfDay: 'night' });
    off();
    expect(loadAppearance(mem({ [APPEARANCE_STORAGE_KEY]: '{not json' }))).toEqual({});
    expect(loadAppearance(undefined)).toEqual({});
  });
});
