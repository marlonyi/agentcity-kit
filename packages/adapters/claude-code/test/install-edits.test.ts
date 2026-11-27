import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { installHooks, uninstallHooks } from '../src/index.js';

describe('claude-code uninstall after user edits', () => {
  it('keeps settings edited after install and removes only AgentCity hooks', () => {
    const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ac-cc-ed-')), 'settings.json');
    fs.writeFileSync(p, '{"model": "opus"}');
    installHooks(p, '/x/agentcity-hook.js');
    const s = JSON.parse(fs.readFileSync(p, 'utf8'));
    s.permissions = { allow: ['Bash(ls)'] };
    s.hooks.Stop.push({ hooks: [{ type: 'command', command: 'mine.sh' }] });
    fs.writeFileSync(p, JSON.stringify(s));
    expect(uninstallHooks(p)).toBe(true);
    const after = JSON.parse(fs.readFileSync(p, 'utf8'));
    expect(after).toEqual({ model: 'opus', permissions: { allow: ['Bash(ls)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'mine.sh' }] }] } });
  });

  it('does not rewrite a file without AgentCity entries', () => {
    const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ac-cc-ed-')), 'settings.json');
    fs.writeFileSync(p, '{ "model":"opus" }\r\n');
    expect(uninstallHooks(p)).toBe(false);
    expect(fs.readFileSync(p, 'utf8')).toBe('{ "model":"opus" }\r\n');
  });
});
