import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HOOK_EVENTS, installGemini, uninstallGemini, verifyGemini } from '../src/index.js';

let root: string;
let geminiDir: string;
let backupDir: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-gemini-'));
  geminiDir = path.join(root, 'home', '.gemini');
  backupDir = path.join(root, 'agentcity', 'backups');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const user = '{\r\n  "theme": "GitHub",\r\n  "mcpServers": {"mine": {"command": "my-mcp"}},\r\n  "hooks": {"AfterTool": [{"matcher": "write_file", "hooks": [{"type": "command", "command": "./fmt.sh"}]}]}\r\n}';
const file = () => path.join(geminiDir, 'settings.json');
const read = () => JSON.parse(fs.readFileSync(file(), 'utf8'));

describe('installGemini / uninstallGemini', () => {
  it('merges without clobbering user config and restores byte for byte', () => {
    fs.mkdirSync(geminiDir, { recursive: true });
    fs.writeFileSync(file(), user);
    const r = installGemini({ geminiDir, backupDir, hookCommand: 'agentcity-gemini-hook' });
    expect(r.ok).toBe(true);
    expect(verifyGemini({ geminiDir })).toBe(true);
    const s = read();
    expect(s.theme).toBe('GitHub');
    expect(s.mcpServers.mine).toEqual({ command: 'my-mcp' });
    expect(s.mcpServers.agentcity).toEqual({ command: 'agentcity-mcp', args: [] });
    expect(s.hooks.AfterTool).toHaveLength(2);
    expect(s.hooks.BeforeTool[0].hooks[0]).toMatchObject({ type: 'command', command: 'agentcity-gemini-hook BeforeTool', timeout: 330000 });
    expect(Object.keys(s.hooks)).toEqual(expect.arrayContaining(Object.keys(HOOK_EVENTS)));

    expect(installGemini({ geminiDir, backupDir, hookCommand: 'agentcity-gemini-hook' }).files[0]?.changed).toBe(false);
    uninstallGemini({ geminiDir, backupDir });
    expect(fs.readFileSync(file(), 'utf8')).toBe(user);
    expect(fs.existsSync(path.join(backupDir, 'gemini'))).toBe(false);
  });

  it('removes created files and dir when nothing existed', () => {
    installGemini({ geminiDir, backupDir });
    expect(read().hooks.AfterAgent[0].hooks[0].command).toMatch(/agentcity-gemini-hook\.js" AfterAgent$/);
    uninstallGemini({ geminiDir, backupDir });
    expect(fs.existsSync(geminiDir)).toBe(false);
  });

  it('without backup removes only AgentCity entries', () => {
    fs.mkdirSync(geminiDir, { recursive: true });
    fs.writeFileSync(file(), user);
    installGemini({ geminiDir, backupDir, hookCommand: 'agentcity-gemini-hook' });
    fs.rmSync(path.join(backupDir, 'gemini'), { recursive: true });
    uninstallGemini({ geminiDir, backupDir });
    expect(read()).toEqual(JSON.parse(user));
  });

  it('refuses to touch invalid JSON', () => {
    fs.mkdirSync(geminiDir, { recursive: true });
    fs.writeFileSync(file(), '{oops');
    expect(() => installGemini({ geminiDir, backupDir })).toThrow(/Invalid JSON/);
    expect(fs.readFileSync(file(), 'utf8')).toBe('{oops');
  });
});
