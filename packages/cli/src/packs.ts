import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { engineUrl } from '@agent-city/spec';
import { MAX_PACK_BYTES, packsDir, summarizePack, validatePack, type Pack } from '@agent-city/engine';
import type { Context } from './context.js';
import type { Flags } from './commands.js';

/**
 * `agentcity pack`: the marketplace. The official catalog ships inside the CLI (works offline); a pack can
 * also come from a local file or, only when asked explicitly, from an https URL. Every pack is validated and
 * shown before installing; policy packs can only deny or ask (see @agent-city/engine packs.ts).
 */
export type CatalogEntry = { id: string; kind: string; name: string; version: string; description: string; file: string; sha256: string };

export const catalogDir = (): string => path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'packs');
const sha256 = (text: string): string => crypto.createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');

export function readCatalog(dir = catalogDir()): CatalogEntry[] {
  try {
    const c = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')) as { packs?: CatalogEntry[] };
    return Array.isArray(c.packs) ? c.packs : [];
  } catch {
    return [];
  }
}

type Source = { text: string; from: string };

async function fetchPack(ctx: Context, url: string): Promise<Source> {
  const u = new URL(url);
  if (u.protocol !== 'https:') throw new Error(ctx.t('packHttpsOnly'));
  const res = await ctx.fetch(url, { signal: AbortSignal.timeout(10_000), redirect: 'error' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > MAX_PACK_BYTES) throw new Error(ctx.t('packTooBig', MAX_PACK_BYTES));
  // Read at most MAX_PACK_BYTES, whatever the server claims: never buffer an unbounded body.
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body?.getReader();
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_PACK_BYTES) { await reader.cancel(); throw new Error(ctx.t('packTooBig', MAX_PACK_BYTES)); }
      chunks.push(value);
    }
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return { text, from: `${u.protocol}//${u.host}${u.pathname}` };
}

/** Catalog id, local file, or (explicit) https URL. Catalog packs are checked against the catalog's sha256. */
async function loadSource(ctx: Context, ref: string, dir: string): Promise<Source> {
  if (/^https?:\/\//i.test(ref)) return fetchPack(ctx, ref);
  const entry = readCatalog(dir).find((e) => e.id === ref);
  if (entry) {
    const text = fs.readFileSync(path.join(dir, entry.file), 'utf8');
    if (sha256(text) !== entry.sha256) throw new Error(ctx.t('packChecksum', entry.id));
    return { text, from: ctx.t('packFromCatalog') };
  }
  if (fs.existsSync(ref)) {
    const bytes = fs.readFileSync(ref); // read once, then check the size of what was read
    if (bytes.length > MAX_PACK_BYTES) throw new Error(ctx.t('packTooBig', MAX_PACK_BYTES));
    return { text: bytes.toString('utf8'), from: path.resolve(ref) };
  }
  throw new Error(ctx.t('packNotFound', ref));
}

async function reloadEngine(ctx: Context): Promise<void> {
  try {
    await ctx.fetch(engineUrl(ctx.port) + '/packs/reload', { method: 'POST', signal: AbortSignal.timeout(2000) });
    ctx.log(ctx.t('packReloaded'));
  } catch {
    ctx.log(ctx.t('packNextStart'));
  }
}

function describe(ctx: Context, p: Pack): void {
  ctx.log(`  ${p.name} (${p.id}@${p.version}) · ${p.kind}${p.author ? ` · ${p.author}` : ''}${p.license ? ` · ${p.license}` : ''}`);
  ctx.log(`  ${p.description}`);
  if (p.kind === 'policies') {
    for (const x of p.policies!) {
      const where = [x.action && `action~/${x.action}/`, x.category && `category~/${x.category}/`, x.target && `target~/${x.target}/`].filter(Boolean).join(' ');
      ctx.log(`    ${x.decision.toUpperCase().padEnd(4)} ${x.id}${x.description ? ` — ${x.description}` : ''}${where ? `  (${where})` : ''}`);
    }
  }
}

export async function packCmd(ctx: Context, args: string[], f: Flags, deps: { catalog?: string } = {}): Promise<number> {
  const [sub, ref] = args;
  const dir = deps.catalog ?? catalogDir();
  const installed = packsDir(ctx.home);

  if (sub === undefined || sub === 'search') {
    const q = (ref ?? '').toLowerCase();
    const list = readCatalog(dir).filter((e) => !q || `${e.id} ${e.name} ${e.description}`.toLowerCase().includes(q));
    if (!list.length) ctx.log(ctx.t('packNone'));
    for (const e of list) ctx.log(`  ${e.id.padEnd(20)} ${e.kind.padEnd(9)} ${e.version.padEnd(7)} ${e.description}`);
    return 0;
  }
  if (sub === 'list') {
    let files: string[] = [];
    try { files = fs.readdirSync(installed).filter((x) => x.endsWith('.json')).sort(); } catch { /* none */ }
    if (!files.length) ctx.log(ctx.t('packNoneInstalled'));
    for (const file of files) {
      try {
        const p = JSON.parse(fs.readFileSync(path.join(installed, file), 'utf8')) as Pack;
        const err = validatePack(p);
        ctx.log(err ? `  ${file}  ✗ ${err}` : `  ${p.id.padEnd(20)} ${p.kind.padEnd(9)} ${p.version}`);
      } catch (e) {
        ctx.log(`  ${file}  ✗ ${(e as Error).message}`);
      }
    }
    return 0;
  }
  if (sub === 'install') {
    if (!ref) { ctx.error(ctx.t('missingArg', 'pack install <id|file|https-url>')); return 1; }
    let src: Source;
    try { src = await loadSource(ctx, ref, dir); } catch (e) { ctx.error(ctx.t('packLoadFailed', (e as Error).message)); return 1; }
    let pack: Pack;
    try { pack = JSON.parse(src.text) as Pack; } catch { ctx.error(ctx.t('packInvalid', 'not JSON')); return 1; }
    const err = validatePack(pack);
    if (err) { ctx.error(ctx.t('packInvalid', err)); return 1; }
    ctx.log(ctx.t('packAbout', src.from));
    describe(ctx, pack);
    if (f.yes !== true && f.y !== true && !(await ctx.confirm(ctx.t('packConfirm', pack.id)))) { ctx.log(ctx.t('cancelled')); return 0; }
    fs.mkdirSync(installed, { recursive: true });
    fs.writeFileSync(path.join(installed, `${pack.id}.json`), JSON.stringify(pack, null, 2) + '\n');
    const s = summarizePack(pack);
    ctx.log(ctx.t('packInstalled', s.id, s.version, s.items));
    await reloadEngine(ctx);
    return 0;
  }
  if (sub === 'remove' || sub === 'rm') {
    const file = ref && /^[a-z0-9][a-z0-9-]{1,47}$/.test(ref) ? path.join(installed, `${ref}.json`) : '';
    if (!file || !fs.existsSync(file)) { ctx.error(ctx.t('packNotInstalled', ref ?? '')); return 1; }
    fs.rmSync(file);
    ctx.log(ctx.t('packRemoved', ref!));
    await reloadEngine(ctx);
    return 0;
  }
  ctx.error(ctx.t('missingArg', 'pack search [q] | install <id|file|https-url> | list | remove <id>'));
  return 1;
}
