import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validatePack } from '@agent-city/engine';
import { catalogDir, createContext, packCmd, readCatalog, run, type Context } from '../src/index.js';
// @ts-expect-error plain ESM script without types
import { buildCatalog } from '../scripts/gen-catalog.mjs';

function tmpCtx(answer = true): { ctx: Context; out: string[]; home: string; asked: string[] } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-cli-packs-'));
  const home = path.join(root, '.agentcity');
  const out: string[] = [];
  const asked: string[] = [];
  const ctx = createContext({
    userHome: root, port: 1, log: (s) => out.push(s), error: (s) => out.push('ERR ' + s),
    confirm: async (q) => { asked.push(q); return answer; },
  }, { AGENTCITY_HOME: home, LANG: 'en_US.UTF-8' });
  return { ctx, out, home, asked };
}

describe('official catalog', () => {
  it('index.json is up to date (run `pnpm --filter @agent-city/cli catalog`)', () => {
    const committed = JSON.parse(fs.readFileSync(path.join(catalogDir(), 'index.json'), 'utf8'));
    expect(committed).toEqual(buildCatalog());
  });
  it('every catalog pack is valid', () => {
    for (const e of readCatalog()) {
      const p = JSON.parse(fs.readFileSync(path.join(catalogDir(), e.file), 'utf8'));
      expect(validatePack(p), e.id).toBeNull();
      expect(p.id).toBe(e.id);
    }
    expect(readCatalog().map((e) => e.id)).toEqual(expect.arrayContaining(['git-cuidadoso', 'produccion-segura', 'desierto']));
  });
});

describe('agentcity pack', () => {
  it('search lists the catalog and filters it', async () => {
    const { ctx, out } = tmpCtx();
    expect(await run(['pack', 'search', 'git'], ctx)).toBe(0);
    expect(out.join('\n')).toMatch(/git-cuidadoso/);
    expect(out.join('\n')).not.toMatch(/desierto/);
  });

  it('install shows every policy, asks, installs; list and remove', async () => {
    const { ctx, out, home, asked } = tmpCtx(true);
    expect(await run(['pack', 'install', 'git-cuidadoso'], ctx)).toBe(0);
    expect(asked).toHaveLength(1);
    expect(out.join('\n')).toMatch(/ASK\s+force-push/);
    expect(out.join('\n')).toMatch(/official catalog/);
    expect(fs.existsSync(path.join(home, 'packs', 'git-cuidadoso.json'))).toBe(true);
    out.length = 0;
    expect(await run(['pack', 'list'], ctx)).toBe(0);
    expect(out.join('\n')).toMatch(/git-cuidadoso\s+policies\s+1\.0\.0/);
    expect(await run(['pack', 'remove', 'git-cuidadoso'], ctx)).toBe(0);
    expect(fs.existsSync(path.join(home, 'packs', 'git-cuidadoso.json'))).toBe(false);
    expect(await run(['pack', 'remove', 'git-cuidadoso'], ctx)).toBe(1);
  });

  it('declining the confirmation installs nothing', async () => {
    const { ctx, home } = tmpCtx(false);
    expect(await run(['pack', 'install', 'produccion-segura'], ctx)).toBe(0);
    expect(fs.existsSync(path.join(home, 'packs'))).toBe(false);
  });

  it('refuses a local pack that tries to allow things', async () => {
    const { ctx, out, home } = tmpCtx(true);
    const file = path.join(home, '..', 'loose.json');
    fs.writeFileSync(file, JSON.stringify({
      agentcityPack: 1, kind: 'policies', id: 'loose', name: 'Loose', version: '1.0.0', description: 'allow all',
      policies: [{ id: 'all', decision: 'allow' }],
    }));
    expect(await run(['pack', 'install', file], ctx)).toBe(1);
    expect(out.join('\n')).toMatch(/only deny or ask/);
    expect(fs.existsSync(path.join(home, 'packs'))).toBe(false);
  });

  it('refuses a catalog pack whose checksum does not match', async () => {
    const { ctx, out } = tmpCtx(true);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-catalog-'));
    fs.copyFileSync(path.join(catalogDir(), 'git-cuidadoso.json'), path.join(dir, 'git-cuidadoso.json'));
    fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ packs: [{ ...readCatalog().find((e) => e.id === 'git-cuidadoso'), sha256: '0'.repeat(64) }] }));
    expect(await packCmd(ctx, ['install', 'git-cuidadoso'], { yes: true }, { catalog: dir })).toBe(1);
    expect(out.join('\n')).toMatch(/checksum/);
  });

  it('stops reading an oversized download (no content-length)', async () => {
    const { ctx, out } = tmpCtx(true);
    let pulled = 0;
    const big = new ReadableStream<Uint8Array>({
      pull(c) { pulled += 64 * 1024; if (pulled > 2 * 1024 * 1024) c.close(); else c.enqueue(new Uint8Array(64 * 1024)); },
    });
    ctx.fetch = (async () => new Response(big, { status: 200 })) as typeof fetch;
    expect(await run(['pack', 'install', 'https://packs.example/huge.json', '--yes'], ctx)).toBe(1);
    expect(out.join('\n')).toMatch(/cannot exceed/);
    expect(pulled).toBeLessThan(1024 * 1024);
  });

  it('refuses a download that announces a size over the limit', async () => {
    const { ctx, out } = tmpCtx(true);
    ctx.fetch = (async () => new Response('{}', { status: 200, headers: { 'content-length': String(10 * 1024 * 1024) } })) as typeof fetch;
    expect(await run(['pack', 'install', 'https://packs.example/x.json', '--yes'], ctx)).toBe(1);
    expect(out.join('\n')).toMatch(/cannot exceed/);
  });

  it('remove refuses ids that are not slugs', async () => {
    const { ctx } = tmpCtx(true);
    expect(await run(['pack', 'remove', '../config'], ctx)).toBe(1);
  });

  it('only fetches https URLs', async () => {
    const { ctx, out } = tmpCtx(true);
    expect(await run(['pack', 'install', 'http://example.com/pack.json', '--yes'], ctx)).toBe(1);
    expect(out.join('\n')).toMatch(/https/);
  });
});
