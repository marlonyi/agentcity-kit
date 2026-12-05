import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const pages = {
  es: ['index', 'inicio-rapido', 'tokens', 'integraciones', 'politicas', 'memoria', 'especificacion', 'protocolo-engine', 'servidor', 'privacidad', 'contribuir'],
  en: ['index', 'quick-start', 'tokens', 'integrations', 'policies', 'memory', 'specification', 'engine-protocol', 'team-server', 'privacy', 'contributing'],
};

describe.skipIf(!fs.existsSync(dist))('docs build output', () => {
  it('has the Spanish pages at the root', () => {
    for (const p of pages.es) expect(fs.existsSync(path.join(dist, `${p}.html`)), p).toBe(true);
    expect(fs.readFileSync(path.join(dist, 'index.html'), 'utf8')).toContain('lang="es"');
  });
  it('has the English pages under /en', () => {
    for (const p of pages.en) expect(fs.existsSync(path.join(dist, 'en', `${p}.html`)), p).toBe(true);
    expect(fs.readFileSync(path.join(dist, 'en', 'index.html'), 'utf8')).toContain('lang="en"');
  });
});
