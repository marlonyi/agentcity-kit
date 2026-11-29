// Builds the standalone public demo (simulated agents, relative paths) into out-demo/.
import { spawnSync } from 'node:child_process';
import process from 'node:process';

const r = spawnSync('next', ['build'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, AGENTCITY_DEMO_BUILD: '1' },
});
process.exit(r.status ?? 1);
