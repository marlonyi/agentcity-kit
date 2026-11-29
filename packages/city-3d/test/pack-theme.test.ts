import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { registerCityTheme, validateCityTheme, type CityThemeInput } from '../src/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));

describe('theme hardening', () => {
  it('a pack theme cannot replace a built-in theme', () => {
    expect(() => registerCityTheme({ id: 'pueblo', name: { es: 'x', en: 'x' } })).toThrow(/built-in/);
  });
  it('ignores __proto__ in community JSON', () => {
    const input = JSON.parse('{"id":"proto-test","name":{"es":"P","en":"P"},"__proto__":{"polluted":true},"palette":{"__proto__":{"x":1}}}');
    const t = registerCityTheme(input as CityThemeInput);
    expect(Object.getPrototypeOf(t)).toBe(Object.prototype);
    expect((t as unknown as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('catalog theme packs', () => {
  it('the official desert theme is a valid city theme', () => {
    const pack = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'cli', 'packs', 'desierto.json'), 'utf8')) as { theme: CityThemeInput };
    expect(validateCityTheme(pack.theme)).toEqual([]);
    const t = registerCityTheme(pack.theme);
    expect(t.id).toBe('desierto');
    expect(t.decor.tree).toBe('palm');
  });
});
