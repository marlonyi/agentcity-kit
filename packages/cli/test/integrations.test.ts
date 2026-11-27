import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createContext, run, type Context } from '../src/index.js';

function tmpCtx(env: NodeJS.ProcessEnv = {}): { ctx: Context; out: string[]; root: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-cli-int-'));
  const out: string[] = [];
  const ctx = createContext(
    { userHome: root, log: (s) => out.push(s), error: (s) => out.push('ERR ' + s) },
    { AGENTCITY_HOME: path.join(root, '.agentcity'), LANG: 'en_US.UTF-8', ...env },
  );
  return { ctx, out, root };
}

describe('codex and gemini integrations', () => {
  it('detects ~/.codex and ~/.gemini, installs, and uninstall restores byte for byte', async () => {
    const { ctx, out, root } = tmpCtx();
    const toml = path.join(root, '.codex', 'config.toml');
    const settings = path.join(root, '.gemini', 'settings.json');
    fs.mkdirSync(path.dirname(toml), { recursive: true });
    fs.mkdirSync(path.dirname(settings), { recursive: true });
    const tomlText = Buffer.from('model = "gpt-5.5"\r\n[mcp_servers.mine]\r\ncommand = "x"\r\n');
    const settingsText = Buffer.from('{\r\n  "theme": "Dracula"\r\n}');
    fs.writeFileSync(toml, tomlText);
    fs.writeFileSync(settings, settingsText);

    expect(await run(['init'], ctx)).toBe(0);
    expect(fs.readFileSync(toml, 'utf8')).toContain('[mcp_servers.agentcity]');
    expect(fs.existsSync(path.join(root, '.codex', 'hooks.json'))).toBe(true);
    const s = JSON.parse(fs.readFileSync(settings, 'utf8'));
    expect(s.theme).toBe('Dracula');
    expect(s.mcpServers.agentcity.command).toBe('agentcity-mcp');
    expect(s.hooks.BeforeTool[0].hooks[0].command).toContain('agentcity-gemini-hook');
    const cfg = JSON.parse(fs.readFileSync(path.join(root, '.agentcity', 'config.json'), 'utf8'));
    expect(cfg.integrations).toEqual(expect.arrayContaining(['codex', 'gemini']));
    expect(out.join('\n')).not.toContain('ERR');
    expect(await run(['init'], ctx)).toBe(0);

    expect(await run(['uninstall'], ctx)).toBe(0);
    expect(fs.readFileSync(toml).equals(tomlText)).toBe(true);
    expect(fs.readFileSync(settings).equals(settingsText)).toBe(true);
    expect(fs.existsSync(path.join(root, '.codex', 'hooks.json'))).toBe(false);
    expect(fs.existsSync(path.join(root, '.agentcity', 'backups', 'adapters'))).toBe(false);
  });

  it('honours AGENTCITY_CODEX_DIR and AGENTCITY_GEMINI_DIR', async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-cli-env-'));
    const codexDir = path.join(base, 'cx');
    const geminiDir = path.join(base, 'gm');
    fs.mkdirSync(codexDir);
    fs.mkdirSync(geminiDir);
    const { ctx } = tmpCtx({ AGENTCITY_CODEX_DIR: codexDir, AGENTCITY_GEMINI_DIR: geminiDir });
    expect(ctx.codexDir).toBe(codexDir);
    expect(await run(['init'], ctx)).toBe(0);
    expect(fs.existsSync(path.join(codexDir, 'config.toml'))).toBe(true);
    expect(fs.existsSync(path.join(geminiDir, 'settings.json'))).toBe(true);
    expect(await run(['uninstall'], ctx)).toBe(0);
    expect(fs.readdirSync(codexDir)).toEqual([]);
    expect(fs.readdirSync(geminiDir)).toEqual([]);
  });
});
