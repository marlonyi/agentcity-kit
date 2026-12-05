import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createContext, run, start, type Context } from '../src/index.js';

const TOKEN = 'acs_0123456789abcdefghijklmnopqrstuvwxyzABCDEFG';

function tmpCtx(whoami: (auth: string) => Response = () => Response.json({ handle: 'ana', name: 'Ana' })): { ctx: Context; out: string[]; home: string; urls: string[] } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-cli-sync-'));
  const home = path.join(root, '.agentcity');
  const out: string[] = [];
  const urls: string[] = [];
  const ctx = createContext({
    userHome: root, port: 1, log: (s) => out.push(s), error: (s) => out.push('ERR ' + s),
    fetch: (async (u: string | URL, init?: RequestInit) => {
      urls.push(String(u));
      if (String(u).endsWith('/api/whoami')) return whoami(String((init?.headers as Record<string, string>)?.authorization ?? ''));
      throw Object.assign(new Error('connect ECONNREFUSED'), { cause: { code: 'ECONNREFUSED' } });
    }) as typeof fetch,
  }, { AGENTCITY_HOME: home, LANG: 'en_US.UTF-8' });
  return { ctx, out, home, urls };
}

describe('agentcity sync', () => {
  it('join checks the token with the server, saves url+token owner-only and says the handle', async () => {
    const { ctx, out, home, urls } = tmpCtx((auth) => (auth === `Bearer ${TOKEN}` ? Response.json({ handle: 'ana' }) : new Response('{}', { status: 401 })));
    expect(await run(['sync', 'join', 'https://agentcity.example.com/whatever', '--token', TOKEN], ctx)).toBe(0);
    expect(urls).toEqual(['https://agentcity.example.com/api/whoami']);
    const cfg = JSON.parse(fs.readFileSync(path.join(home, 'config.json'), 'utf8'));
    expect(cfg.sync).toEqual({ url: 'https://agentcity.example.com', token: TOKEN });
    if (process.platform !== 'win32') expect(fs.statSync(path.join(home, 'config.json')).mode & 0o077).toBe(0);
    expect(out.join('\n')).toMatch(/see you as "ana"/);
    expect(out.join('\n')).not.toContain(TOKEN);
  });

  it('refuses http (except localhost) and rejected tokens, saving nothing', async () => {
    const { ctx, out, home } = tmpCtx(() => new Response('{}', { status: 401 }));
    expect(await run(['sync', 'join', 'http://agentcity.example.com', '--token', TOKEN], ctx)).toBe(1);
    expect(out.join('\n')).toMatch(/https/);
    expect(await run(['sync', 'join', 'https://agentcity.example.com', '--token', 'acs_bad'], ctx)).toBe(1);
    expect(out.join('\n')).toMatch(/rejected that token/);
    expect(fs.existsSync(path.join(home, 'config.json'))).toBe(false);
  });

  it('never follows a redirect with the token, and accepts the token from AGENTCITY_SYNC_TOKEN', async () => {
    const seen: RequestInit[] = [];
    const { ctx, out, home } = tmpCtx();
    ctx.fetch = (async (_u: string | URL, init?: RequestInit) => { seen.push(init ?? {}); throw new TypeError('fetch failed: redirect'); }) as typeof fetch;
    process.env.AGENTCITY_SYNC_TOKEN = TOKEN;
    try {
      expect(await run(['sync', 'join', 'https://agentcity.example.com'], ctx)).toBe(1);
    } finally {
      delete process.env.AGENTCITY_SYNC_TOKEN;
    }
    expect(seen[0]?.redirect).toBe('error');
    expect((seen[0]?.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`);
    expect(fs.existsSync(path.join(home, 'config.json'))).toBe(false);
    expect(out.join('\n')).not.toContain(TOKEN);
  });

  it('prints only a safe handle', async () => {
    const { ctx, out } = tmpCtx(() => Response.json({ handle: '\u001b[31mevil' }));
    expect(await run(['sync', 'join', 'https://agentcity.example.com', '--token', TOKEN], ctx)).toBe(0);
    expect(out.join('\n')).not.toContain('\u001b');
  });

  it('start passes the saved server to the engine; leave removes it', async () => {
    const { ctx, out } = tmpCtx();
    expect(await run(['sync', 'join', 'https://agentcity.example.com', '--token', TOKEN], ctx)).toBe(0);
    let got: { sync?: unknown } = {};
    await start(ctx, {}, { startEngine: async (o) => { got = o; return { port: 4317, close: () => undefined }; }, staticDir: null, wait: false });
    expect(got.sync).toEqual({ url: 'https://agentcity.example.com', token: TOKEN });
    expect(out.join('\n')).toMatch(/Team server sync ON/);

    expect(await run(['sync', 'leave'], ctx)).toBe(0);
    got = {};
    await start(ctx, {}, { startEngine: async (o) => { got = o; return { port: 4317, close: () => undefined }; }, staticDir: null, wait: false });
    expect(got.sync).toBeUndefined();
  });

  it('server start explains what is missing', async () => {
    const { ctx, out } = tmpCtx();
    const saved = { ...process.env };
    for (const k of Object.keys(process.env)) if (k.startsWith('AGENTCITY_')) delete process.env[k];
    try {
      expect(await run(['server', 'start'], ctx)).toBe(1);
      expect(out.join('\n')).toMatch(/AGENTCITY_PUBLIC_URL|npm install -g @agent-city\/server/);
    } finally {
      Object.assign(process.env, saved);
    }
  });
});
