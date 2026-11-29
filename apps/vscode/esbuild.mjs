import { build } from 'esbuild';
import process from 'node:process';

await build({
  entryPoints: ['src/extension.ts'],
  bundle: true,
  outfile: 'dist/extension.js',
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  // ws optional native addons are not needed.
  external: ['vscode', 'bufferutil', 'utf-8-validate'],
  sourcemap: !process.argv.includes('--minify'),
  minify: process.argv.includes('--minify'),
  logLevel: 'info',
});
