import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  {
    // The simulation must stay renderer-agnostic so it can run on a server later.
    files: ['src/sim/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['three', 'three/*', '**/render/*', '**/physics/*', '@dimforge/*'],
              message: 'src/sim must not depend on rendering or physics.',
            },
          ],
        },
      ],
      'no-restricted-globals': ['error', 'window', 'document', 'performance'],
    },
  },
);
