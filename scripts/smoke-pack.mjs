// Installs @agent-city/cli the way a user would (from packed tarballs, in an empty folder) and checks
// that `agentcity start` serves /health and the web UI, and that `agentcity status` talks to it.
// Run after `pnpm build`. Never calls a bare `npx agentcity`: that name on npm belongs to another project.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import console from 'node:console';
import { fileURLToPath } from 'node:url';
import { setTimeout } from 'node:timers';

const { fetch } = globalThis;

const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const win = process.platform === 'win32';
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'pipe', shell: win, encoding: 'utf8' });

// Map workspace package names to folders, then collect @agent-city/cli's runtime dependency closure.
const dirs = new Map();
for (const group of ['packages', 'packages/adapters']) {
  for (const d of fs.readdirSync(path.join(repo, group))) {
    const pj = path.join(repo, group, d, 'package.json');
    if (fs.existsSync(pj)) dirs.set(JSON.parse(fs.readFileSync(pj, 'utf8')).name, path.join(repo, group, d));
  }
}
const needed = new Set();
const visit = (name) => {
  if (needed.has(name) || !dirs.has(name)) return;
  needed.add(name);
  const pj = JSON.parse(fs.readFileSync(path.join(dirs.get(name), 'package.json'), 'utf8'));
  for (const dep of Object.keys(pj.dependencies ?? {})) visit(dep);
};
visit('@agent-city/cli');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-smoke-'));
const tgz = path.join(tmp, 'tgz');
const app = path.join(tmp, 'app');
fs.mkdirSync(tgz);
fs.mkdirSync(app);
for (const name of needed) run('pnpm', ['pack', '--pack-destination', tgz], dirs.get(name));
console.log(`packed: ${[...needed].join(', ')}`);

fs.writeFileSync(path.join(app, 'package.json'), '{"name":"smoke","private":true}');
run('npm', ['install', '--no-audit', '--no-fund', ...fs.readdirSync(tgz).map((f) => path.join(tgz, f))], app);

const bin = path.join(app, 'node_modules', '.bin', win ? 'agentcity.cmd' : 'agentcity');
const port = String(43000 + Math.floor(Math.random() * 1000));
const env = { ...process.env, AGENTCITY_HOME: path.join(tmp, 'home'), AGENTCITY_PORT: port };
const engine = spawn(bin, ['start', '--port', port], { env, shell: win, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
engine.stdout.on('data', (c) => (log += c));
engine.stderr.on('data', (c) => (log += c));

const base = `http://127.0.0.1:${port}`;
let failure = '';
try {
  let health;
  for (let i = 0; i < 60 && !health; i++) {
    try { health = await (await fetch(`${base}/health`)).json(); } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  if (!health?.ok) throw new Error('engine did not answer /health');
  const ui = await fetch(`${base}/`);
  if (ui.status !== 200 || !(await ui.text()).includes('<html')) throw new Error(`web UI not served (HTTP ${ui.status})`);
  const status = execFileSync(bin, ['status'], { env, shell: win, encoding: 'utf8' });
  if (!status.includes(port)) throw new Error(`unexpected status output:\n${status}`);
  if (!fs.existsSync(path.join(env.AGENTCITY_HOME, 'memory.db'))) throw new Error('memory.db was not created (store fell back to memory)');
  if (/SQLite unavailable|ExperimentalWarning/.test(log)) throw new Error(`unexpected warning in engine output:\n${log}`);
  console.log(`ok: ${health.name} ${health.version} (spec ${health.specVersion}) on ${process.platform}, node ${process.version}`);
} catch (err) {
  failure = `${err.message}\n--- engine output ---\n${log}`;
} finally {
  if (win) { try { execFileSync('taskkill', ['/pid', String(engine.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* already gone */ } }
  else engine.kill();
}
if (failure) { console.error(`smoke test failed: ${failure}`); process.exit(1); }
