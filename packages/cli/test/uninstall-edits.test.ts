import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createContext, run, type Context } from '../src/index.js';

function tmpCtx(env: NodeJS.ProcessEnv = {}): { ctx: Context; out: string[]; root: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-cli-ed-'));
  const out: string[] = [];
  const ctx = createContext(
    { userHome: root, log: (s) => out.push(s), error: (s) => out.push('ERR ' + s) },
    { AGENTCITY_HOME: path.join(root, '.agentcity'), LANG: 'en_US.UTF-8', ...env },
  );
  return { ctx, out, root };
}
const readJson = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'));
const editJson = (f: string, fn: (o: Record<string, unknown>) => void) => {
  const o = readJson(f);
  fn(o);
  fs.writeFileSync(f, JSON.stringify(o, null, 2));
};

describe('cli uninstall keeps edits made after init', () => {
  it('surgically cleans edited files of all four tools, restores the rest byte for byte', async () => {
    const { ctx, out, root } = tmpCtx();
    const claude = path.join(root, '.claude', 'settings.json');
    const cursorMcp = path.join(root, '.cursor', 'mcp.json');
    const toml = path.join(root, '.codex', 'config.toml');
    const gemini = path.join(root, '.gemini', 'settings.json');
    for (const f of [claude, cursorMcp, toml, gemini]) fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(claude, '{"model": "opus"}');
    fs.writeFileSync(cursorMcp, '{"mcpServers": {}}');
    fs.writeFileSync(toml, 'model = "gpt-5.5"\r\n');
    fs.writeFileSync(gemini, '{"theme": "Dracula"}');

    expect(await run(['init'], ctx)).toBe(0);
    editJson(claude, (o) => { o.permissions = { allow: ['Bash(ls)'] }; });
    editJson(cursorMcp, (o) => { (o.mcpServers as Record<string, unknown>).later = { command: 'later' }; });
    fs.appendFileSync(toml, '\n[profiles.fast]\nmodel = "mini"\n');
    editJson(gemini, (o) => { o.model = 'gemini-3'; });

    expect(await run(['uninstall'], ctx)).toBe(0);
    expect(readJson(claude)).toEqual({ model: 'opus', permissions: { allow: ['Bash(ls)'] } });
    expect(readJson(cursorMcp)).toEqual({ mcpServers: { later: { command: 'later' } } });
    const t = fs.readFileSync(toml, 'utf8');
    expect(t).toContain('[profiles.fast]');
    expect(t).not.toContain('agentcity');
    expect(readJson(gemini)).toEqual({ theme: 'Dracula', model: 'gemini-3', hooks: {}, mcpServers: {} });
    // Files untouched after init are still removed/restored exactly.
    expect(fs.existsSync(path.join(root, '.codex', 'hooks.json'))).toBe(false);
    expect(fs.existsSync(path.join(root, '.cursor', 'hooks.json'))).toBe(false);
    expect(out.join('\n')).toContain('was edited after init');
  });

  it('removes backups/adapters but keeps its own (restored) backups', async () => {
    const { ctx, root } = tmpCtx();
    fs.mkdirSync(path.join(root, '.gemini'), { recursive: true });
    expect(await run(['init'], ctx)).toBe(0);
    const backups = path.join(root, '.agentcity', 'backups');
    expect(fs.existsSync(path.join(backups, 'adapters'))).toBe(true);
    expect(await run(['uninstall'], ctx)).toBe(0);
    expect(fs.existsSync(path.join(backups, 'adapters'))).toBe(false);
    const own = fs.readdirSync(backups);
    expect(own.length).toBe(1);
    expect(fs.existsSync(path.join(backups, own[0]!, 'manifest.json'))).toBe(true);
    expect(fs.existsSync(path.join(backups, own[0]!, 'restored'))).toBe(true);
  });

  it('uses CODEX_HOME when AGENTCITY_CODEX_DIR is not set', () => {
    const { ctx } = tmpCtx({ CODEX_HOME: '/custom/codex' });
    expect(ctx.codexDir).toBe('/custom/codex');
    const { ctx: c2 } = tmpCtx({ CODEX_HOME: '/custom/codex', AGENTCITY_CODEX_DIR: '/override' });
    expect(c2.codexDir).toBe('/override');
  });
});
