import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installCursor, uninstallCursor } from '../src/index.js';

let root: string;
let cursorDir: string;
let backupDir: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-cursor-ed-'));
  cursorDir = path.join(root, '.cursor');
  backupDir = path.join(root, 'backups');
  fs.mkdirSync(cursorDir, { recursive: true });
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('cursor uninstall after user edits', () => {
  it('keeps a server added after install and removes only agentcity', () => {
    const mcp = path.join(cursorDir, 'mcp.json');
    fs.writeFileSync(mcp, '{"mcpServers": {}}');
    installCursor({ cursorDir, backupDir, hookCommand: 'agentcity-cursor-hook' });
    const cur = JSON.parse(fs.readFileSync(mcp, 'utf8'));
    cur.mcpServers.later = { command: 'later-mcp' };
    fs.writeFileSync(mcp, JSON.stringify(cur));
    const r = uninstallCursor({ cursorDir, backupDir });
    expect(JSON.parse(fs.readFileSync(mcp, 'utf8')).mcpServers).toEqual({ later: { command: 'later-mcp' } });
    expect(fs.existsSync(path.join(cursorDir, 'hooks.json'))).toBe(false);
    expect(r.messages.join('\n')).toContain('edited after install');
  });

  it('without edits restores byte for byte', () => {
    const mcp = path.join(cursorDir, 'mcp.json');
    fs.writeFileSync(mcp, '{ "mcpServers": {} }\r\n');
    installCursor({ cursorDir, backupDir, hookCommand: 'agentcity-cursor-hook' });
    uninstallCursor({ cursorDir, backupDir });
    expect(fs.readFileSync(mcp, 'utf8')).toBe('{ "mcpServers": {} }\r\n');
  });

  it('leaves a pre-existing foreign mcpServers.agentcity intact on install and uninstall', () => {
    const mcp = path.join(cursorDir, 'mcp.json');
    const mine = { command: 'my-own-agentcity', args: ['--x'] };
    const read = () => JSON.parse(fs.readFileSync(mcp, 'utf8'));
    fs.writeFileSync(mcp, JSON.stringify({ mcpServers: { agentcity: mine } }));
    const r = installCursor({ cursorDir, backupDir, hookCommand: 'agentcity-cursor-hook' });
    expect(read().mcpServers.agentcity).toEqual(mine);
    expect(r.messages.join(' ')).toContain('left untouched');
    installCursor({ cursorDir, backupDir, hookCommand: 'agentcity-cursor-hook' });
    expect(read().mcpServers.agentcity).toEqual(mine);
    fs.writeFileSync(mcp, JSON.stringify({ ...read(), extra: 1 })); // force surgical path
    uninstallCursor({ cursorDir, backupDir });
    expect(read()).toEqual({ mcpServers: { agentcity: mine }, extra: 1 });
  });

  it('without manifest only removes a server running agentcity-mcp', () => {
    const mcp = path.join(cursorDir, 'mcp.json');
    fs.writeFileSync(mcp, JSON.stringify({ mcpServers: { agentcity: { command: 'other' } } }));
    uninstallCursor({ cursorDir, backupDir });
    expect(JSON.parse(fs.readFileSync(mcp, 'utf8')).mcpServers.agentcity).toEqual({ command: 'other' });
    fs.writeFileSync(mcp, JSON.stringify({ mcpServers: { agentcity: { command: 'agentcity-mcp' } } }));
    uninstallCursor({ cursorDir, backupDir });
    expect(JSON.parse(fs.readFileSync(mcp, 'utf8')).mcpServers).toEqual({});
  });
});
