import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installCodex, uninstallCodex } from '../src/index.js';

let root: string;
let codexDir: string;
let backupDir: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-codex-ed-'));
  codexDir = path.join(root, '.codex');
  backupDir = path.join(root, 'backups');
  fs.mkdirSync(codexDir, { recursive: true });
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('codex uninstall after user edits', () => {
  it('keeps edits in config.toml and restores the untouched hooks.json state', () => {
    const toml = path.join(codexDir, 'config.toml');
    const original = 'model = "gpt-5.5"\r\n';
    fs.writeFileSync(toml, original);
    installCodex({ codexDir, backupDir, hookCommand: 'agentcity-codex-hook' });
    fs.appendFileSync(toml, '\n[profiles.fast]\nmodel = "mini"\n');
    const r = uninstallCodex({ codexDir, backupDir });
    const after = fs.readFileSync(toml, 'utf8');
    expect(after).toContain('[profiles.fast]');
    expect(after).toContain('model = "gpt-5.5"');
    expect(after).not.toContain('agentcity');
    expect(fs.existsSync(path.join(codexDir, 'hooks.json'))).toBe(false); // untouched => deleted (did not exist)
    expect(r.messages.join('\n')).toContain('edited after install');
  });

  it('without edits restores byte for byte', () => {
    const toml = path.join(codexDir, 'config.toml');
    fs.writeFileSync(toml, 'a = 1\r\n');
    installCodex({ codexDir, backupDir, hookCommand: 'agentcity-codex-hook' });
    uninstallCodex({ codexDir, backupDir });
    expect(fs.readFileSync(toml, 'utf8')).toBe('a = 1\r\n');
  });
});
