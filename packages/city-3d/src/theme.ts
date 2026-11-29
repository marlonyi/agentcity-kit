import { createContext, useContext } from 'react';
import type { StepCategory } from '@agentcity/spec';
import { STATION_COLORS } from './stations.js';
import type { Uniform } from './style.js';

/** A colour that changes between day and night (lerped by the night factor). */
export type DayNight = { day: string; night: string };

/** Built-in tree / decoration kinds. Unknown kinds fall back to `conifer`. */
export type TreeKind = 'conifer' | 'round' | 'palm' | 'neon' | 'none';
export type ParticleKind = 'none' | 'snow';

/**
 * A city theme. Pure data (JSON-serialisable): building shapes are referenced by id (see `registerBuildingShape`).
 * Community themes may be partial; `resolveCityTheme` fills any missing field from the `pueblo` theme.
 */
export type CityTheme = {
  id: string;
  name: { es: string; en: string };
  palette: {
    sky: DayNight;
    ground: DayNight;
    road: DayNight;
    /** Emissive colour added to the streets at night (neon streets). Omit for plain streets. */
    roadGlow?: string;
    roadLine: string;
    /** true = the dashed road line glows (unlit). */
    roadLineGlow?: boolean;
    plaza: string;
    pad: string;
    hemi: DayNight;
    lamp: string;
    lampGlow: string;
    cloud: string;
    /** Water around the island. Present = the ground becomes an island with a beach. */
    water?: DayNight;
    beach?: string;
    windowOn: string;
    windowOff: string;
    tower: { a: string; b: string; base: string };
    /** Main wall colour per station category. */
    walls: Partial<Record<StepCategory, string>>;
    /** Accent (roof / sign) colour per station category. Defaults to the category colour. */
    accents: Partial<Record<StepCategory, string>>;
    /** Minimum night factor (0..1): a theme can stay dusky even at noon. */
    minNight?: number;
  };
  /** Building shape id per category (`library`, `hut`, `igloo`, `neonTower`... or a registered one). */
  buildings: Partial<Record<StepCategory, string>>;
  decor: {
    tree: TreeKind;
    trees: number;
    trunk: string;
    crown: string;
    crown2: string;
    /** Tree crowns are unlit (glow): neon holo trees. */
    crownGlow?: boolean;
    clouds: boolean;
    particles: ParticleKind;
    fountain: boolean;
  };
  /** Optional uniform overrides per tool id; `*` applies to every tool. */
  uniforms?: Record<string, Partial<Uniform>>;
};

export type ThemeId = 'pueblo' | 'neon' | 'isla' | 'invierno';
export const BUILTIN_THEME_IDS: readonly ThemeId[] = ['pueblo', 'neon', 'isla', 'invierno'];

const PUEBLO: CityTheme = {
  id: 'pueblo',
  name: { es: 'Pueblo', en: 'Village' },
  palette: {
    sky: { day: '#8fb7cf', night: '#0e1524' },
    ground: { day: '#86b46a', night: '#2b4436' },
    road: { day: '#d9cdb3', night: '#5a5a62' },
    roadLine: '#f4ecd8',
    plaza: '#e8dcc2',
    pad: '#c9b99a',
    hemi: { day: '#fff4e0', night: '#6f86c0' },
    lamp: '#ffe7a3',
    lampGlow: '#ffd98a',
    cloud: '#ffffff',
    windowOn: '#ffd98a',
    windowOff: '#2b3240',
    tower: { a: '#f4f1ea', b: '#d9534f', base: '#e9e4da' },
    walls: {
      search: '#e9e2d0', read: '#e8d9a8', write: '#f0d9c4', execute: '#b9bec7',
      test: '#e3efe9', plan: '#dbe9f1', communicate: '#efe6f5', other: '#d8dbe0',
    },
    accents: { ...STATION_COLORS },
  },
  buildings: {
    search: 'library', read: 'archive', write: 'workshop', execute: 'factory',
    test: 'lab', plan: 'blueprint', communicate: 'antenna', other: 'kiosk',
  },
  decor: { tree: 'conifer', trees: 34, trunk: '#7a5233', crown: '#4f8a4a', crown2: '#63a35a', clouds: true, particles: 'none', fountain: true },
};

const NEON: CityTheme = {
  id: 'neon',
  name: { es: 'Neón', en: 'Neon' },
  palette: {
    sky: { day: '#2a2150', night: '#090616' },
    ground: { day: '#24203a', night: '#120f22' },
    road: { day: '#3a3550', night: '#1d1a2c' },
    roadGlow: '#4a1660',
    roadLine: '#29f0ff',
    roadLineGlow: true,
    plaza: '#2e2946',
    pad: '#1c1930',
    hemi: { day: '#d9ccff', night: '#a48cff' },
    lamp: '#ff4fd8',
    lampGlow: '#ff4fd8',
    cloud: '#5b4c8a',
    windowOn: '#29f0ff',
    windowOff: '#3a3358',
    tower: { a: '#5a5490', b: '#ff4fd8', base: '#3a3560' },
    walls: {
      search: '#5a5290', read: '#4c4880', write: '#64528a', execute: '#4a5482',
      test: '#46647c', plan: '#53528e', communicate: '#5f4c88', other: '#524e78',
    },
    accents: {
      search: '#29f0ff', read: '#ffd000', write: '#ff7a3d', execute: '#ff4f8a',
      test: '#39ff9e', plan: '#4f9dff', communicate: '#d06bff', other: '#b8c0ff',
    },
    minNight: 0.6,
  },
  buildings: { read: 'neonTower', plan: 'neonTower', other: 'neonTower' },
  decor: { tree: 'neon', trees: 22, trunk: '#6a64a0', crown: '#ff4fd8', crown2: '#29f0ff', crownGlow: true, clouds: false, particles: 'none', fountain: true },
  uniforms: { '*': { trim: '#29f0ff' } },
};

const ISLA: CityTheme = {
  id: 'isla',
  name: { es: 'Isla', en: 'Island' },
  palette: {
    sky: { day: '#7fd0e8', night: '#0b1a2e' },
    ground: { day: '#7cc46a', night: '#264a35' },
    road: { day: '#f1e2b8', night: '#6b6450' },
    roadLine: '#fff6dc',
    plaza: '#f6e7bf',
    pad: '#e8d29c',
    hemi: { day: '#fff6e0', night: '#6f90c0' },
    lamp: '#ffcf7a',
    lampGlow: '#ffb84d',
    cloud: '#ffffff',
    water: { day: '#2fa7c9', night: '#0d3550' },
    beach: '#efd9a0',
    windowOn: '#ffd98a',
    windowOff: '#4a3a2a',
    tower: { a: '#fdf6e8', b: '#2fa7c9', base: '#e8d6b0' },
    walls: {
      search: '#f3e3c3', read: '#e9cfa0', write: '#f5d9b5', execute: '#d8c7a8',
      test: '#e6f3ea', plan: '#e3eef2', communicate: '#f2e4ef', other: '#ead8b8',
    },
    accents: {
      search: '#e07a3c', read: '#c98b2b', write: '#d65a4a', execute: '#7a6a5a',
      test: '#3fb68b', plan: '#2f8fc9', communicate: '#b65fc9', other: '#c9a56b',
    },
  },
  buildings: { search: 'hut', read: 'hut', communicate: 'hut', other: 'hut' },
  decor: { tree: 'palm', trees: 26, trunk: '#9c7346', crown: '#3f9a45', crown2: '#6b4a2a', clouds: true, particles: 'none', fountain: true },
  uniforms: { '*': { pants: '#f2e6c9' } },
};

const INVIERNO: CityTheme = {
  id: 'invierno',
  name: { es: 'Invierno', en: 'Winter' },
  palette: {
    sky: { day: '#c9d8e6', night: '#141b2e' },
    ground: { day: '#eef3f7', night: '#5d6a80' },
    road: { day: '#b9c2cc', night: '#4a5262' },
    roadLine: '#ffffff',
    plaza: '#dfe6ee',
    pad: '#d4dde6',
    hemi: { day: '#f4f8ff', night: '#7f95c8' },
    lamp: '#ffe7a3',
    lampGlow: '#ffd98a',
    cloud: '#eef2f7',
    windowOn: '#ffc86b',
    windowOff: '#3b4458',
    tower: { a: '#f7f9fc', b: '#c0392b', base: '#e1e7ee' },
    walls: {
      search: '#c96f4a', read: '#b5835a', write: '#a8523c', execute: '#8f97a3',
      test: '#dfeaf0', plan: '#c7d6e2', communicate: '#d8cce6', other: '#f4f7fb',
    },
    accents: {
      search: '#f7f9fc', read: '#f7f9fc', write: '#f7f9fc', execute: '#f7f9fc',
      test: '#5aa7d6', plan: '#f7f9fc', communicate: '#9b7fd1', other: '#5aa7d6',
    },
  },
  buildings: { other: 'igloo', read: 'igloo' },
  decor: { tree: 'conifer', trees: 34, trunk: '#5e4330', crown: '#2f5e4a', crown2: '#f4f8fb', clouds: true, particles: 'snow', fountain: false },
  uniforms: { '*': { trim: '#c0392b' } },
};

const registry = new Map<string, CityTheme>([PUEBLO, NEON, ISLA, INVIERNO].map((t) => [t.id, t]));

const HEX = /^#[0-9a-f]{3,8}$/i;

/** Returns the list of problems of a (possibly partial) theme; empty = valid. Never throws. */
export function validateCityTheme(input: unknown): string[] {
  const errs: string[] = [];
  if (!input || typeof input !== 'object') return ['theme must be an object'];
  const t = input as Partial<CityTheme>;
  if (typeof t.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,40}$/.test(t.id)) errs.push('id must be a lowercase slug');
  const walk = (v: unknown, path: string): void => {
    if (typeof v === 'string') {
      if (/(color|palette)/.test(path) && !HEX.test(v)) errs.push(`${path} must be a #hex colour`);
    } else if (typeof v === 'function') errs.push(`${path} must be data, not a function`);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  walk(t.palette, 'palette');
  if (t.decor && typeof t.decor.trees === 'number' && (t.decor.trees < 0 || t.decor.trees > 200)) errs.push('decor.trees must be 0..200');
  if (t.buildings) for (const [k, v] of Object.entries(t.buildings)) if (typeof v !== 'string') errs.push(`buildings.${k} must be a shape id`);
  return errs;
}

type Deep<T> = { [K in keyof T]?: T[K] extends object ? Deep<T[K]> : T[K] };
/** A theme as written by the community: everything except `id` and `name` is optional. */
export type CityThemeInput = Pick<CityTheme, 'id' | 'name'> & Deep<Omit<CityTheme, 'id' | 'name'>>;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function merge<T>(base: T, over: unknown): T {
  if (!isObj(base) || !isObj(over)) return (over === undefined ? base : over) as T;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (v === undefined || k === '__proto__' || k === 'constructor' || k === 'prototype') continue; // community JSON
    out[k] = merge((base as Record<string, unknown>)[k], v);
  }
  return out as T;
}

/** Fills a partial theme from `pueblo` (the reference theme). */
export function completeCityTheme(input: CityThemeInput): CityTheme {
  return merge(PUEBLO, input);
}

/** Registers (or replaces) a theme. Throws with the list of problems if it is invalid. */
export function registerCityTheme(input: CityThemeInput, opts: { replaceBuiltin?: boolean } = {}): CityTheme {
  if (!opts.replaceBuiltin && (BUILTIN_THEME_IDS as readonly string[]).includes(input?.id)) {
    throw new Error(`invalid city theme: ${input.id} is a built-in theme`);
  }
  const errs = validateCityTheme(input);
  if (errs.length) throw new Error(`invalid city theme: ${errs.join('; ')}`);
  const full = completeCityTheme(input);
  registry.set(full.id, full);
  return full;
}

export function getCityTheme(id: string): CityTheme | undefined {
  return registry.get(id);
}

export function listCityThemes(): CityTheme[] {
  return [...registry.values()];
}

/** Any input (id, full or partial theme, garbage) to a complete theme. Unknown ids and invalid themes give `pueblo`. */
export function resolveCityTheme(theme: CityTheme | CityThemeInput | ThemeId | string | undefined): CityTheme {
  if (typeof theme === 'string') return registry.get(theme) ?? PUEBLO;
  if (theme && validateCityTheme(theme).length === 0) return completeCityTheme(theme as CityThemeInput);
  return PUEBLO;
}

/** Uniform of a tool with the theme overrides (`*` first, then the tool's own). */
export function themedUniform(base: Uniform, theme: CityTheme, tool: string): Uniform {
  const u = theme.uniforms;
  if (!u) return base;
  const all = u['*'];
  const own = u[tool.toLowerCase()];
  if (!all && !own) return base;
  return { ...base, ...all, ...own };
}

/* ------------------------------------------------------------------ scene context */

export type RenderQuality = 'high' | 'saver';
export type CityLook = { theme: CityTheme; saver: boolean };
export const LookContext = createContext<CityLook>({ theme: PUEBLO, saver: false });
export const useLook = (): CityLook => useContext(LookContext);
