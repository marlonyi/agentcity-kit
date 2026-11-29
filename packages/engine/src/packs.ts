import fs from 'node:fs';
import path from 'node:path';
import type { Policy } from '@agentcity/spec';
import { isPolicyArray } from './policies.js';

/**
 * Marketplace packs (opt-in, local files in ~/.agentcity/packs/<id>.json).
 *
 * - `policies` packs can only TIGHTEN control: every policy must be `deny` or `ask`, and pack policies are
 *   evaluated AFTER the user's own policies. A third-party pack can never allow what the user blocks.
 * - `theme` packs carry a city theme (open format of @agentcity/city-3d). The engine only checks size and
 *   shape; the web UI validates the theme fully before using it.
 */
export const PACK_FORMAT = 1;
export const MAX_PACK_BYTES = 256 * 1024;
const MAX_PACK_POLICIES = 100;
const ID_RE = /^[a-z0-9][a-z0-9-]{1,47}$/;
/** Same rule as the 3D theme validator (@agentcity/city-3d validateCityTheme), minus built-in ids. */
export const THEME_ID_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
export const BUILTIN_THEME_IDS = ['pueblo', 'neon', 'isla', 'invierno'] as const;
const VERSION_RE = /^\d+\.\d+\.\d+$/;

export type PackKind = 'policies' | 'theme';
export type Pack = {
  agentcityPack: typeof PACK_FORMAT;
  kind: PackKind;
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  license?: string;
  policies?: Policy[];
  theme?: Record<string, unknown> & { id: string };
};
export type PackSummary = Pick<Pack, 'kind' | 'id' | 'name' | 'version' | 'description' | 'author' | 'license'> & { items: number };

const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

/** Returns an error message, or null when `v` is a well-formed pack. */
export function validatePack(v: unknown): string | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return 'a pack must be a JSON object';
  const p = v as Record<string, unknown>;
  if (p.agentcityPack !== PACK_FORMAT) return `agentcityPack must be ${PACK_FORMAT}`;
  if (!str(p.id, 48) || !ID_RE.test(p.id)) return 'id must be lowercase letters, digits and dashes (2-48)';
  if (!str(p.name, 80)) return 'name is required (max 80)';
  if (!str(p.version, 20) || !VERSION_RE.test(p.version)) return 'version must look like 1.0.0';
  if (!str(p.description, 300)) return 'description is required (max 300)';
  for (const k of ['author', 'license'] as const) if (p[k] !== undefined && !str(p[k], 80)) return `${k} must be a short string`;
  if (p.kind === 'policies') {
    if (!isPolicyArray(p.policies) || p.policies.length === 0 || p.policies.length > MAX_PACK_POLICIES) {
      return `policies must be 1-${MAX_PACK_POLICIES} valid policies`;
    }
    const loose = p.policies.find((x) => x.decision === 'allow');
    if (loose) return `policy ${loose.id}: packs may only deny or ask (they can never loosen your control)`;
    if (p.theme !== undefined) return 'a policies pack cannot carry a theme';
    return null;
  }
  if (p.kind === 'theme') {
    const t = p.theme as Record<string, unknown> | undefined;
    if (!t || typeof t !== 'object' || Array.isArray(t) || !str(t.id, 41) || !THEME_ID_RE.test(t.id)) return 'theme must be an object with a valid id (2-41 chars)';
    if ((BUILTIN_THEME_IDS as readonly string[]).includes(t.id)) return 'a pack cannot replace a built-in theme';
    if (p.policies !== undefined) return 'a theme pack cannot carry policies';
    return null;
  }
  return "kind must be 'policies' or 'theme'";
}

export const summarizePack = (p: Pack): PackSummary => ({
  kind: p.kind, id: p.id, name: p.name, version: p.version, description: p.description,
  ...(p.author ? { author: p.author } : {}), ...(p.license ? { license: p.license } : {}),
  items: p.kind === 'policies' ? p.policies!.length : 1,
});

export const packsDir = (home: string): string => path.join(home, 'packs');

export type LoadedPacks = {
  packs: PackSummary[];
  /** Pack policies, ids prefixed `pack:<packId>:`; evaluated after the user's policies. */
  policies: Policy[];
  themes: Pack['theme'][];
  invalid: { file: string; error: string }[];
};

export function loadPacks(home: string): LoadedPacks {
  const out: LoadedPacks = { packs: [], policies: [], themes: [], invalid: [] };
  let files: string[] = [];
  try { files = fs.readdirSync(packsDir(home)).filter((f) => f.endsWith('.json')).sort(); } catch { return out; }
  for (const file of files) {
    const full = path.join(packsDir(home), file);
    try {
      if (!fs.lstatSync(full).isFile()) throw new Error('not a regular file');
      const bytes = fs.readFileSync(full);
      if (bytes.length > MAX_PACK_BYTES) throw new Error(`larger than ${MAX_PACK_BYTES} bytes`);
      const p = JSON.parse(bytes.toString('utf8')) as Pack;
      const err = validatePack(p);
      if (err) throw new Error(err);
      if (`${p.id}.json` !== file) throw new Error(`file name must be ${p.id}.json`);
      out.packs.push(summarizePack(p));
      if (p.kind === 'policies') out.policies.push(...p.policies!.map((x) => ({ ...x, id: `pack:${p.id}:${x.id}` })));
      else out.themes.push(p.theme);
    } catch (e) {
      out.invalid.push({ file, error: (e as Error).message });
    }
  }
  return out;
}
