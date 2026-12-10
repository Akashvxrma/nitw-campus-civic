import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/.wrangler/**', 'vendor/**'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  { rules: { 'no-console': 'error' } },
  // The logger is the single place allowed to write to the console.
  { files: ['apps/api/src/shared/logger.ts'], rules: { 'no-console': ['error', { allow: ['info', 'error'] }] } },
);
