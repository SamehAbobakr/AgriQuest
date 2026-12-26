import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  {
    ignores: [
      'dist/**', 'node_modules/**', 'artifacts/**', 'playwright-report/**', 'test-results/**',
      'public/**', 'ops/**', '.wrangler/**', '.vite/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx,mjs}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      // Classic hooks rules only. eslint-plugin-react-hooks v7's "recommended" preset also enables the new
      // React Compiler lint rules (set-state-in-effect, refs, purity, ...) which this React 18 codebase was not
      // written against; keeping the two correctness rules gives useful signal without rewriting every page.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // The UI text is Arabic; unused identifiers are reported as warnings so existing legacy code stays visible
      // without blocking CI on style. Errors (real bugs such as hooks misuse or undefined variables) still fail.
      // Capitalised destructured callback args are JSX components (e.g. [key, label, Icon]); ESLint's base
      // no-unused-vars does not see JSX usage without eslint-plugin-react's jsx-uses-vars, so allow them.
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_|^[A-Z]', varsIgnorePattern: '^[A-Z_]', caughtErrors: 'none' }],
      'no-empty': ['warn', { allowEmptyCatch: true }],
    },
  },
  {
    files: ['functions/**/*.js'],
    languageOptions: { globals: { ...globals.serviceworker, HTMLRewriter: 'readonly' } },
  },
  {
    files: ['tests/**/*.{js,mjs}', 'scripts/**/*.mjs'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // Standalone CommonJS render scripts run under Node (require / Buffer / process / console).
    files: ['scripts/**/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } },
  },
  {
    // k6 scripts run in the goja VM with k6 globals (not Node/browser).
    files: ['load-tests/**/*.js'],
    languageOptions: {
      globals: { __ENV: 'readonly', __VU: 'readonly', __ITER: 'readonly', console: 'readonly' },
    },
  },
  {
    files: ['load-tests/**/*.mjs', 'load-tests/setup-users.mjs', 'load-tests/run-progressive.mjs'],
    languageOptions: { globals: { ...globals.node } },
  },
];
