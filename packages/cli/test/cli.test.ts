import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createContext, parseArgs, run, start, type Context } from '../src/index.js';

function tmpCtx(over: Partial<Context> = {}): { ctx: Context; out: string[]; root: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-cli-'));
  const out: string[] = [];
  const ctx = createContext({
    userHome: root,
    log: (s) => out.push(s),
    error: (s) => out.push('ERR ' + s),
    ...over,
  }, { AGENTCITY_HOME: path.join(root, '.agentcity'), LANG: 'en_US.UTF-8' });
  return { ctx, out, root };
}

describe('init / uninstall', () => {
  it('restores settings.json byte for byte, even after repeated init', async () => {
    const { ctx, root } = tmpCtx();
    const settings = path.join(root, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(settings), { recursive: true });
    const original = Buffer.from('{\r\n  "model": "opus",\r\n  "hooks": {"Stop": [{"hooks": [{"type": "command", "command": "echo hi"}]}]}\r\n}');
    fs.writeFileSync(settings, original);

    expect(await run(['init'], ctx)).toBe(0);
    const after = JSON.parse(fs.readFileSync(settings, 'utf8'));
    expect(after.model).toBe('opus');
    expect(after.hooks.Stop).toHaveLength(2);
    expect(after.hooks.PreToolUse[0].hooks[0].command).toContain('agentcity-hook');
    expect(fs.existsSync(path.join(root, '.agentcity', 'config.json'))).toBe(true);
    expect(await run(['init'], ctx)).toBe(0);

    expect(await run(['uninstall'], ctx)).toBe(0);
    expect(fs.readFileSync(settings).equals(original)).toBe(true);
  });

  it('removes settings.json if it did not exist before init', async () => {
    const { ctx, root } = tmpCtx();
    fs.mkdirSync(path.join(root, '.claude'));
    await run(['init'], ctx);
    const settings = path.join(root, '.claude', 'settings.json');
    expect(fs.existsSync(settings)).toBe(true);
    await run(['uninstall'], ctx);
    expect(fs.existsSync(settings)).toBe(false);
  });

  it('honours an injected settings path and reports nothing detected', async () => {
    const { ctx, out } = tmpCtx();
    expect(await run(['init'], ctx)).toBe(0);
    expect(out.join('\n')).toContain('No supported agent detected');
  });
});

describe('start', () => {
  it('passes port, home and staticDir to startEngine', async () => {
    const { ctx, out } = tmpCtx();
    let got: unknown;
    const code = await start(ctx, { port: '5000' }, {
      startEngine: async (o) => { got = o; return { port: o.port ?? 0, close: () => undefined }; },
      staticDir: '/static', wait: false,
    });
    expect(code).toBe(0);
    expect(got).toEqual({ port: 5000, home: ctx.home, staticDir: '/static' });
    expect(out.join('\n')).toContain('http://127.0.0.1:5000');
  });
  it('--mobile asks for the phone page and prints a QR code, the link and a warning', async () => {
    const { ctx, out } = tmpCtx();
    let got: { mobile?: unknown } = {};
    const url = 'http://192.168.1.20:43210/#t=abc';
    const code = await start(ctx, { mobile: true, 'mobile-port': '43210' }, {
      startEngine: async (o) => { got = o; return { port: 4317, mobile: { port: 43210, urls: [url] }, close: () => undefined }; },
      staticDir: null, wait: false,
    });
    expect(code).toBe(0);
    expect(got.mobile).toEqual({ port: 43210 });
    const text = out.join('\n');
    expect(text).toContain(url);
    expect(text).toMatch(/[▀▄█]/); // QR drawn with block characters
    expect(text).toMatch(/Anyone with this link/);
  });
  it('rejects an invalid --mobile-port instead of picking a random one', async () => {
    const { ctx, out } = tmpCtx();
    let called = false;
    const code = await start(ctx, { 'mobile-port': 'abc' }, {
      startEngine: async () => { called = true; return { port: 4317, close: () => undefined }; }, staticDir: null, wait: false,
    });
    expect(code).toBe(1);
    expect(called).toBe(false);
    expect(out.join('\n')).toMatch(/Invalid --mobile-port "abc"/);
  });
  it('without --mobile the phone page is not requested', async () => {
    const { ctx } = tmpCtx();
    let got: { mobile?: unknown } = {};
    await start(ctx, {}, { startEngine: async (o) => { got = o; return { port: 4317, close: () => undefined }; }, staticDir: null, wait: false });
    expect(got.mobile).toBeUndefined();
  });
  it('shows a friendly error when another engine owns the home', async () => {
    const { ctx, out } = tmpCtx();
    const code = await start(ctx, {}, {
      startEngine: async () => { throw Object.assign(new Error('locked'), { code: 'ENGINE_LOCKED', pid: 42, lockPort: 4317 }); },
      staticDir: null, wait: false,
    });
    expect(code).toBe(1);
    expect(out.join('\n')).toMatch(/pid 42.*4317/);
  });
});

describe('engine commands', () => {
  it('status reports engine down without throwing', async () => {
    const { ctx, out } = tmpCtx({ port: 1 });
    expect(await run(['status'], ctx)).toBe(1);
    expect(out.join('\n')).toMatch(/not running|failed/i);
  });

  it('policy add PUTs the merged list', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const body = init?.method === 'PUT' ? { ok: true } : [{ id: 'a', decision: 'ask' }];
      return new Response(JSON.stringify(body), { status: 200 });
    }) as typeof fetch;
    const { ctx } = tmpCtx({ fetch: fakeFetch });
    expect(await run(['policy', 'add', '--decision', 'deny', '--action', 'Bash', '--target', 'rm -rf', '--id', 'b'], ctx)).toBe(0);
    const put = calls.find((c) => c.init?.method === 'PUT');
    expect(JSON.parse(String(put?.init?.body))).toEqual([
      { id: 'a', decision: 'ask' },
      { id: 'b', decision: 'deny', enabled: true, action: 'Bash', target: 'rm -rf' },
    ]);
  });

  it('approve posts decision', async () => {
    let got: { url: string; body: unknown } | undefined;
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      got = { url, body: JSON.parse(String(init?.body)) };
      return new Response('{"ok":true}', { status: 200 });
    }) as typeof fetch;
    const { ctx } = tmpCtx({ fetch: fakeFetch });
    expect(await run(['deny', 'r1', '--reason', 'no'], ctx)).toBe(0);
    expect(got).toEqual({ url: 'http://127.0.0.1:4317/approvals/r1', body: { decision: 'deny', by: 'cli', reason: 'no' } });
  });
});

describe('parseArgs / i18n', () => {
  it('parses flags', () => {
    expect(parseArgs(['memory', 'add', 'x', '--tag', 'a', '--tag', 'b', '--open'])).toEqual({
      positional: ['memory', 'add', 'x'], flags: { tag: ['a', 'b'], open: true },
    });
  });
  it('spanish texts', async () => {
    const out: string[] = [];
    const ctx = createContext({ log: (s) => out.push(s) }, { LANG: 'es_ES.UTF-8' });
    await run([], ctx);
    expect(out[0]).toContain('Comandos');
  });
});
