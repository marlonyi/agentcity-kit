// Copies out-demo/ to out-artifact/ renaming path segments that start with "_"
// (reserved by some static hosts, e.g. Claude artifacts) and rewriting references.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'out-demo');
const dst = path.join(root, 'out-artifact');

const renames = [
  ['_next/static', 'nx/static'],
  ['/_next/', '/nx/'], // runtime public path ("./_next/", e + "/_next/")
  ['_buildManifest', 'buildManifest'],
  ['_ssgManifest', 'ssgManifest'],
  ['pages/_app', 'pages/app'],
  ['pages/_error', 'pages/error'],
  ['app/_not-found', 'app/not-found-page'],
];
const rewrite = (s) => renames.reduce((acc, [a, b]) => acc.split(a).join(b), s);

if (!fs.existsSync(src)) { console.error('Run build:demo first.'); process.exit(1); }
fs.rmSync(dst, { recursive: true, force: true });
for (const rel of fs.readdirSync(src, { recursive: true })) {
  const from = path.join(src, rel);
  if (fs.statSync(from).isDirectory()) continue;
  const relPosix = rel.split(path.sep).join('/');
  if (relPosix.startsWith('404') || relPosix.endsWith('.txt')) continue;
  const to = path.join(dst, rewrite(relPosix));
  if (to.split(path.sep).some((seg) => seg.startsWith('_'))) { console.error(`Unhandled "_" path: ${relPosix}`); process.exit(1); }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  if (/\.(html|js|css|json)$/.test(rel)) fs.writeFileSync(to, rewrite(fs.readFileSync(from, 'utf8')));
  else fs.copyFileSync(from, to);
}
console.log(`out-artifact/ ready (${fs.readdirSync(dst, { recursive: true }).length} entries)`);
