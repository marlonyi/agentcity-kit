import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'smol-toml';
import { HOOK_EVENTS, installCodex, uninstallCodex, verifyCodex } from '../src/index.js';

let root: string;
let codexDir: string;
let backupDir: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-codex-'));
  codexDir = path.join(root, 'home', '.codex');
  backupDir = path.join(root, 'agentcity', 'backups');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const userToml = '# my config\r\nmodel = "gpt-5.5"\r\napproval_policy = "on-request"\r\n\r\n[mcp_servers.mine]\r\ncommand = "my-mcp"\r\nargs = ["--x"]';
const userHooks = '{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"./notify.sh"}]}]}}';
const readText = (f: string) => fs.readFileSync(path.join(codexDir, f), 'utf8');

describe('installCodex / uninstallCodex', () => {
  it('merges without clobbering user config and restores byte for byte', () => {
    fs.mkdirSync(codexDir, { recursive: true });
    fs.writeFileSync(path.join(codexDir, 'config.toml'), userToml);
    fs.writeFileSync(path.join(codexDir, 'hooks.json'), userHooks);

    const r = installCodex({ codexDir, backupDir, hookCommand: 'agentcity-codex-hook' });
    expect(r.ok).toBe(true);
    expect(verifyCodex({ codexDir })).toBe(true);
    const toml = readText('config.toml');
    expect(toml.startsWith(userToml)).toBe(true); // user text preserved verbatim
    const data = parse(toml) as { model: string; mcp_servers: Record<string, unknown> };
    expect(data.model).toBe('gpt-5.5');
    expect(data.mcp_servers.mine).toEqual({ command: 'my-mcp', args: ['--x'] });
    expect(data.mcp_servers.agentcity).toEqual({ command: 'agentcity-mcp', args: [] });
    const hooks = JSON.parse(readText('hooks.json'));
    expect(hooks.hooks.Stop).toHaveLength(2);
    expect(hooks.hooks.PreToolUse[0].hooks[0]).toEqual({ type: 'command', command: 'agentcity-codex-hook PreToolUse', timeout: 330 });
    expect(Object.keys(hooks.hooks)).toEqual(expect.arrayContaining(Object.keys(HOOK_EVENTS)));
    expect(HOOK_EVENTS.SessionEnd).toBeLessThanOrEqual(3);

    const r2 = installCodex({ codexDir, backupDir, hookCommand: 'agentcity-codex-hook' });
    expect(r2.files.every((f) => !f.changed)).toBe(true);

    uninstallCodex({ codexDir, backupDir });
    expect(readText('config.toml')).toBe(userToml);
    expect(readText('hooks.json')).toBe(userHooks);
    expect(fs.existsSync(path.join(backupDir, 'codex'))).toBe(false);
  });

  it('removes created files and dir when nothing existed', () => {
    installCodex({ codexDir, backupDir });
    expect(JSON.parse(readText('hooks.json')).hooks.Stop[0].hooks[0].command).toMatch(/agentcity-codex-hook\.js" Stop$/);
    uninstallCodex({ codexDir, backupDir });
    expect(fs.existsSync(codexDir)).toBe(false);
  });

  it('without backup removes only AgentCity entries', () => {
    fs.mkdirSync(codexDir, { recursive: true });
    fs.writeFileSync(path.join(codexDir, 'config.toml'), 'model = "o3"\n');
    installCodex({ codexDir, backupDir, hookCommand: 'agentcity-codex-hook' });
    fs.rmSync(path.join(backupDir, 'codex'), { recursive: true });
    uninstallCodex({ codexDir, backupDir });
    expect(readText('config.toml')).toBe('model = "o3"\n');
    expect(JSON.parse(readText('hooks.json')).hooks).toEqual({});
  });

  it('refuses to touch invalid TOML', () => {
    fs.mkdirSync(codexDir, { recursive: true });
    fs.writeFileSync(path.join(codexDir, 'config.toml'), 'model = ');
    expect(() => installCodex({ codexDir, backupDir })).toThrow(/Invalid TOML/);
    expect(readText('config.toml')).toBe('model = ');
  });
});
