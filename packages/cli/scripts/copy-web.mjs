/* global console, process */
// Copies the static web export (apps/web/out) into packages/cli/web so `npx agentcity start` serves the UI.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, '..', '..', '..', 'apps', 'web', 'out');
const dest = path.join(here, '..', 'web');
if (!fs.existsSync(path.join(src, 'index.html'))) {
  console.warn('[agentcity] apps/web/out not found; the CLI will be built without the web UI.');
  process.exit(0);
}
fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(src, dest, { recursive: true });
console.log(`[agentcity] web UI copied to ${path.relative(process.cwd(), dest)}`);
