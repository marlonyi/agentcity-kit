import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { autostartTarget } from '../src/autostart.js';

describe('autostartTarget (cross-platform silent background startup)', () => {
  it('generates a hidden WScript VBS launcher on Windows', () => {
    const t = autostartTarget({
      platform: 'win32',
      appData: 'C:\\Users\\Dev\\AppData\\Roaming',
      nodeBin: 'C:\\Program Files\\nodejs\\node.exe',
      cliBin: 'C:\\repo\\packages\\cli\\dist\\bin.js',
      port: 4317,
    });
    expect(t.file).toBe(path.join('C:\\Users\\Dev\\AppData\\Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'AgentCity.vbs'));
    expect(t.content).toContain('WScript.Shell');
    expect(t.content).toContain(', 0, False');
    expect(t.content).toContain('start');
  });

  it('generates a LaunchAgent plist on macOS', () => {
    const t = autostartTarget({
      platform: 'darwin',
      homeDir: '/Users/dev',
      nodeBin: '/usr/local/bin/node',
      cliBin: '/usr/local/lib/agentcity/bin.js',
      port: 4400,
    });
    expect(t.file).toContain('LaunchAgents');
    expect(t.content).toContain('<key>RunAtLoad</key>');
    expect(t.content).toContain('<string>4400</string>');
  });

  it('generates a systemd user service on Linux', () => {
    const t = autostartTarget({
      platform: 'linux',
      homeDir: '/home/dev',
      nodeBin: '/usr/bin/node',
      cliBin: '/usr/lib/agentcity/bin.js',
    });
    expect(t.file).toContain('systemd');
    expect(t.content).toContain('ExecStart=');
    expect(t.content).toContain('WantedBy=default.target');
  });
});
