import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installGemini, uninstallGemini, verifyGemini } from '../src/index.js';

let root: string;
let geminiDir: string;
let backupDir: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-gemini-ed-'));
  geminiDir = path.join(root, '.gemini');
  backupDir = path.join(root, 'backups');
  fs.mkdirSync(geminiDir, { recursive: true });
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
const file = () => path.join(geminiDir, 'settings.json');
const read = () => JSON.parse(fs.readFileSync(file(), 'utf8'));
const hookCommand = 'agentcity-gemini-hook';

describe('gemini uninstall after user edits', () => {
  it('keeps edits made after install and removes only AgentCity entries', () => {
    fs.writeFileSync(file(), '{"theme": "GitHub"}');
    installGemini({ geminiDir, backupDir, hookCommand });
    fs.writeFileSync(file(), JSON.stringify({ ...read(), model: 'gemini-3' }));
    const r = uninstallGemini({ geminiDir, backupDir });
    const s = read();
    expect(s).toMatchObject({ theme: 'GitHub', model: 'gemini-3' });
    expect(s.mcpServers.agentcity).toBeUndefined();
    expect(JSON.stringify(s.hooks)).not.toContain('agentcity-gemini-hook');
    expect(r.restored).toEqual([]);
    expect(r.messages.join('\n')).toContain('edited after install');
  });

  it('leaves a pre-existing foreign mcpServers.agentcity intact on install and uninstall', () => {
    const mine = { command: 'my-own-agentcity', args: ['--x'] };
    fs.writeFileSync(file(), JSON.stringify({ mcpServers: { agentcity: mine } }));
    const r = installGemini({ geminiDir, backupDir, hookCommand });
    expect(read().mcpServers.agentcity).toEqual(mine);
    expect(r.messages.join('\n')).toContain('left untouched');
    expect(verifyGemini({ geminiDir })).toBe(true);
    installGemini({ geminiDir, backupDir, hookCommand }); // re-install keeps ownership info
    expect(read().mcpServers.agentcity).toEqual(mine);
    fs.writeFileSync(file(), JSON.stringify({ ...read(), theme: 'X' })); // force surgical path
    uninstallGemini({ geminiDir, backupDir });
    expect(read().mcpServers.agentcity).toEqual(mine);
    expect(read().theme).toBe('X');
  });

  it('without edits still restores byte for byte / deletes the created file', () => {
    installGemini({ geminiDir, backupDir, hookCommand });
    uninstallGemini({ geminiDir, backupDir });
    expect(fs.existsSync(file())).toBe(false);
  });
});
