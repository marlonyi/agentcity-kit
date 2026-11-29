// Runs `cargo <cmd>` in src-tauri only if cargo exists; otherwise exits 0 with a warning.
import { spawnSync } from 'node:child_process';
import process from 'node:process';
import console from 'node:console';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const cmd = process.argv[2] ?? 'check';
const shell = process.platform === 'win32';
if (process.env.AGENTCITY_SKIP_CARGO === '1') {
  console.warn(`[desktop] AGENTCITY_SKIP_CARGO=1: skipping "cargo ${cmd}" (the desktop workflow builds Rust).`);
  process.exit(0);
}
const probe = spawnSync('cargo', ['--version'], { stdio: 'ignore', shell });
if (probe.status !== 0) {
  console.warn(`[desktop] cargo not found: skipping "cargo ${cmd}". Install Rust: https://v2.tauri.app/start/prerequisites/`);
  process.exit(0);
}
const cwd = join(dirname(fileURLToPath(import.meta.url)), '..', 'src-tauri');
const r = spawnSync('cargo', [cmd], { cwd, stdio: 'inherit', shell });
process.exit(r.status ?? 1);
