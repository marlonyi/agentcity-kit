import { defineConfig } from 'vitest/config';

// Scene tests render whole cities with three.js; under a parallel `pnpm test` they can exceed vitest's 5 s default.
export default defineConfig({ test: { testTimeout: 30_000 } });
