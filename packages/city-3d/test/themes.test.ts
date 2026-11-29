import { describe, expect, it } from 'vitest';
import {
  BUILTIN_THEME_IDS, completeCityTheme, getCityTheme, listCityThemes, registerCityTheme, resolveCityTheme, themedUniform, validateCityTheme,
} from '../src/theme.js';
import { buildingShapeIds, resolveBuilding } from '../src/Buildings.js';
import { treeLayers } from '../src/World.js';
import { chooseQuality } from '../src/quality.js';
import { uniformForTool } from '../src/style.js';
import { RING_CATEGORIES } from '../src/stations.js';

describe('city themes', () => {
  it('ships 4 valid, JSON-serialisable built-in themes', () => {
    expect(BUILTIN_THEME_IDS).toEqual(['pueblo', 'neon', 'isla', 'invierno']);
    for (const id of BUILTIN_THEME_IDS) {
      const t = getCityTheme(id)!;
      expect(t.id).toBe(id);
      expect(validateCityTheme(t)).toEqual([]);
      expect(JSON.parse(JSON.stringify(t))).toEqual(t); // pure data: no functions, no class instances
      expect(t.name.es && t.name.en).toBeTruthy();
      for (const c of RING_CATEGORIES) {
        expect(t.palette.walls[c] ?? completeCityTheme(t).palette.walls[c]).toMatch(/^#/);
        const b = resolveBuilding(t, c);
        expect(b.classic.kind).toBe('building');
      }
      expect(['conifer', 'round', 'palm', 'neon', 'none']).toContain(t.decor.tree);
    }
  });

  it('each built-in theme has its own look', () => {
    const [p, n, i, w] = BUILTIN_THEME_IDS.map((id) => getCityTheme(id)!);
    expect(n!.palette.roadLineGlow).toBe(true);
    expect(n!.palette.minNight).toBeGreaterThan(0.5);
    expect(i!.palette.water).toBeDefined();
    expect(i!.decor.tree).toBe('palm');
    expect(w!.decor.particles).toBe('snow');
    expect(new Set([p, n, i, w].map((t) => t!.palette.ground.day)).size).toBe(4);
  });

  it('registers community themes (partial, filled from pueblo) and rejects invalid ones', () => {
    const t = registerCityTheme({ id: 'desierto', name: { es: 'Desierto', en: 'Desert' }, palette: { ground: { day: '#e8c88a', night: '#5a4a30' } }, decor: { tree: 'round', trees: 10 } });
    expect(getCityTheme('desierto')).toBe(t);
    expect(listCityThemes().map((x) => x.id)).toContain('desierto');
    expect(t.palette.sky).toEqual(getCityTheme('pueblo')!.palette.sky);
    expect(t.decor.trunk).toBe(getCityTheme('pueblo')!.decor.trunk);
    expect(() => registerCityTheme({ id: 'Bad Id', name: { es: 'x', en: 'x' } })).toThrow(/slug/);
    expect(() => registerCityTheme({ id: 'bad', name: { es: 'x', en: 'x' }, palette: { plaza: 'red' } })).toThrow(/hex/);
    expect(validateCityTheme({ id: 'fn', name: { es: 'x', en: 'x' }, palette: { walls: { read: (() => '#fff') as unknown as string } } })).not.toEqual([]);
  });

  it('never breaks: unknown ids, garbage and unknown shapes fall back', () => {
    expect(resolveCityTheme('nope').id).toBe('pueblo');
    expect(resolveCityTheme(undefined).id).toBe('pueblo');
    expect(resolveCityTheme(42 as unknown as string).id).toBe('pueblo');
    const t = completeCityTheme({ id: 'odd', name: { es: 'o', en: 'o' }, buildings: { read: 'does-not-exist' } });
    expect(resolveBuilding(t, 'read').body).toBeUndefined();
    expect(resolveBuilding(t, 'weird-category').classic).toBe(resolveBuilding(t, 'other').classic);
    expect(treeLayers('banana')).toHaveLength(3);
    expect(buildingShapeIds()).toEqual(expect.arrayContaining(['hut', 'igloo', 'neonTower', 'kiosk']));
  });

  it('applies uniform overrides (* then per tool)', () => {
    const base = uniformForTool('codex');
    const t = completeCityTheme({ id: 'u', name: { es: 'u', en: 'u' }, uniforms: { '*': { trim: '#000000' }, codex: { shirt: '#111111' } } });
    expect(themedUniform(base, t, 'codex')).toEqual({ ...base, trim: '#000000', shirt: '#111111' });
    expect(themedUniform(base, getCityTheme('pueblo')!, 'codex')).toBe(base);
  });
});

describe('quality selection', () => {
  it('explicit choices win', () => {
    expect(chooseQuality('high', { renderer: 'SwiftShader' })).toBe('high');
    expect(chooseQuality('saver', { renderer: 'NVIDIA GeForce RTX 4070' })).toBe('saver');
  });
  it('auto picks saver on weak hardware or low battery', () => {
    expect(chooseQuality('auto', {})).toBe('high');
    expect(chooseQuality('auto', { renderer: 'ANGLE (NVIDIA GeForce RTX 3060)', cores: 16, memoryGb: 8 })).toBe('high');
    expect(chooseQuality('auto', { renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)', cores: 8, memoryGb: 8 })).toBe('high');
    expect(chooseQuality('auto', { renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))' })).toBe('saver');
    expect(chooseQuality('auto', { renderer: 'llvmpipe (LLVM 15.0.7, 256 bits)' })).toBe('saver');
    expect(chooseQuality('auto', { renderer: 'Intel(R) HD Graphics 4000' })).toBe('saver');
    expect(chooseQuality(undefined, { cores: 2 })).toBe('saver');
    expect(chooseQuality('auto', { cores: 4, memoryGb: 4 })).toBe('saver');
    expect(chooseQuality('auto', { cores: 8, memoryGb: 8, battery: { level: 0.1, charging: false } })).toBe('saver');
    expect(chooseQuality('auto', { cores: 8, memoryGb: 8, battery: { level: 0.1, charging: true } })).toBe('high');
    expect(chooseQuality('auto', { saveData: true })).toBe('saver');
  });
});
