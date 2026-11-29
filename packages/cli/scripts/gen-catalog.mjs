// Regenerates packs/index.json (the official catalog shipped with the CLI) with a sha256 per pack.
// A test fails if a pack changes without regenerating the catalog.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'packs');

export function buildCatalog() {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json').sort();
  return {
    agentcityCatalog: 1,
    packs: files.map((file) => {
      // Hash the text with LF line endings so the catalog is identical on Windows, macOS and Linux.
      const bytes = Buffer.from(fs.readFileSync(path.join(dir, file), 'utf8').replace(/\r\n/g, '\n'));
      const p = JSON.parse(bytes.toString('utf8'));
      return { id: p.id, kind: p.kind, name: p.name, version: p.version, description: p.description, file, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
    }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(buildCatalog(), null, 2) + '\n');
  console.log('wrote packs/index.json');
}
