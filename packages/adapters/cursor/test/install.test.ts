import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HOOK_EVENTS, installCursor, uninstallCursor } from '../src/index.js';

let root: string;
let cursorDir: string;
let backupDir: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-cursor-'));
  cursorDir = path.join(root, 'home', '.cursor');
  backupDir = path.join(root, 'agentcity', 'backups');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const userHooks = '{\n  "version": 1,\n  "hooks": { "afterFileEdit": [{ "command": "./format.sh" }] }\n}';
const userMcp = '{"mcpServers":{"mine":{"command":"my-mcp"}}}';
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(cursorDir, f), 'utf8'));

describe('installCursor / uninstallCursor', () => {
  it('merges without clobbering user config and restores byte for byte', () => {
    fs.mkdirSync(cursorDir, { recursive: true });
    fs.writeFileSync(path.join(cursorDir, 'hooks.json'), userHooks);
    fs.writeFileSync(path.join(cursorDir, 'mcp.json'), userMcp);

    const r = installCursor({ cursorDir, backupDir, hookCommand: 'agentcity-cursor-hook' });
    expect(r.ok).toBe(true);
    const hooks = read('hooks.json');
    expect(hooks.hooks.afterFileEdit).toEqual([{ command: './format.sh' }, { command: 'agentcity-cursor-hook afterFileEdit', timeout: 5 }]);
    expect(Object.keys(hooks.hooks)).toEqual(expect.arrayContaining(Object.keys(HOOK_EVENTS)));
    const mcp = read('mcp.json');
    expect(mcp.mcpServers.mine).toEqual({ command: 'my-mcp' });
    expect(mcp.mcpServers.agentcity).toMatchObject({ command: 'agentcity-mcp' });

    // idempotent
    const r2 = installCursor({ cursorDir, backupDir, hookCommand: 'agentcity-cursor-hook' });
    expect(r2.files.every((f) => !f.changed)).toBe(true);
    expect(read('hooks.json').hooks.afterFileEdit).toHaveLength(2);

    uninstallCursor({ cursorDir, backupDir });
    expect(fs.readFileSync(path.join(cursorDir, 'hooks.json'), 'utf8')).toBe(userHooks);
    expect(fs.readFileSync(path.join(cursorDir, 'mcp.json'), 'utf8')).toBe(userMcp);
    expect(fs.existsSync(path.join(backupDir, 'cursor'))).toBe(false);
  });

  it('removes created files and dir when nothing existed', () => {
    installCursor({ cursorDir, backupDir });
    expect(fs.existsSync(path.join(cursorDir, 'hooks.json'))).toBe(true);
    expect(read('hooks.json').hooks.stop[0].command).toMatch(/agentcity-cursor-hook\.js" stop$/);
    uninstallCursor({ cursorDir, backupDir });
    expect(fs.existsSync(cursorDir)).toBe(false);
  });

  it('refuses to touch invalid JSON', () => {
    fs.mkdirSync(cursorDir, { recursive: true });
    fs.writeFileSync(path.join(cursorDir, 'hooks.json'), '{oops');
    expect(() => installCursor({ cursorDir, backupDir })).toThrow(/Invalid JSON/);
    expect(fs.readFileSync(path.join(cursorDir, 'hooks.json'), 'utf8')).toBe('{oops');
  });
});
