// Architecture rules enforced here so AGENTS.md does not have to repeat them.
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Selectors for no-restricted-syntax. Each file override re-composes the list it needs. */
const BAN_NEW_DATE = {
  selector: "NewExpression[callee.name='Date']",
  message:
    'All calendar math lives in src/state/dateIndex.ts (UTC-only, dayIndex 0..7669). Import from there.',
};
const BAN_DATE_PARSE = {
  selector: "CallExpression[callee.object.name='Date'][callee.property.name='parse']",
  message: 'Date.parse is timezone-dependent. Use isoToDayIndex() from src/state/dateIndex.ts.',
};
const BAN_HISTORY_WRITE = {
  selector: 'MemberExpression[property.name=/^(replaceState|pushState)$/]',
  message:
    'URL writes go only through src/state/urlSync.ts (debounced; Safari throws SecurityError on frequent replaceState).',
};
const BAN_SET_DATA = {
  selector: "CallExpression[callee.property.name='setData']",
  message:
    'GeoJSON setData goes only through src/map/eventsLayer.ts (diff-skip + one update in flight, NFR-04).',
};
const BAN_INNER_HTML = {
  selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
  message: 'Only ArticleReader may inject the build-time prerendered article HTML.',
};
const BAN_INNER_HTML_DOM = {
  selector: 'AssignmentExpression > MemberExpression[property.name=/^(innerHTML|outerHTML)$/]',
  message: 'Do not assign innerHTML/outerHTML. Render via JSX.',
};

const ALL_SYNTAX_BANS = [
  BAN_NEW_DATE,
  BAN_DATE_PARSE,
  BAN_HISTORY_WRITE,
  BAN_SET_DATA,
  BAN_INNER_HTML,
  BAN_INNER_HTML_DOM,
];
const without = (...drop) => ['error', ...ALL_SYNTAX_BANS.filter((s) => !drop.includes(s))];

export default tseslint.config(
  { ignores: ['dist/', 'coverage/', 'node_modules/', 'public/'] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      eqeqeq: ['error', 'always'],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      'no-restricted-syntax': ['error', ...ALL_SYNTAX_BANS],
      // Local-time Date getters/formatters shift the day in non-UTC+3 timezones.
      'no-restricted-properties': [
        'error',
        ...[
          'getFullYear',
          'getMonth',
          'getDate',
          'getDay',
          'setFullYear',
          'setMonth',
          'setDate',
          'toLocaleDateString',
        ].map((property) => ({
          property,
          message: 'Use UTC helpers from src/state/dateIndex.ts.',
        })),
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'maplibre-gl', message: 'MapLibre is imported only inside src/map/**.' },
            { name: 'react', message: 'Stack is Preact. Import from preact / preact/hooks.' },
            { name: 'react-dom', message: 'Stack is Preact.' },
          ],
        },
      ],
    },
  },
  {
    files: ['src/state/dateIndex.ts'],
    rules: { 'no-restricted-syntax': without(BAN_NEW_DATE) },
  },
  {
    files: ['src/state/urlSync.ts'],
    rules: { 'no-restricted-syntax': without(BAN_HISTORY_WRITE) },
  },
  {
    files: ['src/map/eventsLayer.ts'],
    rules: { 'no-restricted-syntax': without(BAN_SET_DATA) },
  },
  {
    files: ['src/components/ArticleReader.tsx'],
    rules: { 'no-restricted-syntax': without(BAN_INNER_HTML) },
  },
  {
    files: ['src/map/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: [{ name: 'react', message: 'Stack is Preact.' }] },
      ],
    },
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx'],
    rules: { 'no-restricted-syntax': without(BAN_NEW_DATE) },
  },
  {
    files: ['**/*.js'],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: { projectService: false, project: null },
    },
  },
  prettier,
);
