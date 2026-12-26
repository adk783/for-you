// ESLint flat config, built on the official recommended preset.
// Source: https://eslint.org/docs/latest/use/configure/configuration-files (ESLint 10.17).
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', 'docs/data/', 'private/'] },
  js.configs.recommended,
  {
    // Browser code. `google` is the global defined by the Google Maps JavaScript API.
    files: ['docs/js/**/*.js', 'dev/**/*.js'],
    languageOptions: { globals: { ...globals.browser, google: 'readonly' } },
  },
  {
    files: ['tools/**/*.mjs', 'tests/**/*.js', '*.mjs', '*.js'],
    languageOptions: { globals: globals.node },
  },
];
