import tseslint from 'typescript-eslint';

export default [
  { ignores: ['**/dist/**', '**/node_modules/**', '**/coverage/**', 'packages/database/generated/**'] },
  ...tseslint.configs.recommended,
];
