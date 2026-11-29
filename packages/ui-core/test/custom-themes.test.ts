import { describe, expect, it } from 'vitest';
import { createAgentCityStore, sanitizeCustomThemes } from '../src/index.js';

describe('custom themes from packs', () => {
  it('keeps only slug ids with short es/en names, never built-ins or duplicates', () => {
    const ok = { id: 'desierto', name: { es: 'Desierto', en: 'Desert' }, palette: {} };
    const out = sanitizeCustomThemes([
      ok, { ...ok }, { id: 'pueblo', name: { es: 'x', en: 'x' } }, { id: 'Bad Id', name: { es: 'x', en: 'x' } },
      { id: 'noname' }, null, 'x', { id: 'long', name: { es: 'x'.repeat(61), en: 'x' } },
    ]);
    expect(out.map((t) => t.id)).toEqual(['desierto']);
  });
  it('the store exposes them', () => {
    const s = createAgentCityStore({ lang: 'es' });
    s.getState().setCustomThemes([{ id: 'desierto', name: { es: 'Desierto', en: 'Desert' } }]);
    expect(s.getState().customThemes).toHaveLength(1);
  });
});
