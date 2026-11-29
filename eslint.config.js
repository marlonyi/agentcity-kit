import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/out/**', '**/out-demo/**', '**/out-artifact/**', '**/.next/**', '**/node_modules/**', '**/*.config.*', '**/next-env.d.ts', 'packages/cli/web/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  // Node build/helper scripts (scripts/*.mjs) run under Node, not in the browser.
  { files: ['**/*.mjs', '**/*.cjs'], languageOptions: { globals: { process: 'readonly', console: 'readonly', Buffer: 'readonly', URL: 'readonly' } } },
  { rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }] } },
);
