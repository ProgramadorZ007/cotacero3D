import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    files: ['src/data/**/*.{ts,tsx}', 'src/engine/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: 'La capa de datos/motor debe ser independiente de React.' },
            { name: 'react-dom', message: 'La capa de datos/motor debe ser independiente de React.' },
            { name: 'maplibre-gl', message: 'La capa de datos/motor debe ser independiente de MapLibre.' },
          ],
          patterns: ['react/*', 'react-dom/*', 'maplibre-gl/*'],
        },
      ],
    },
  },
  {
    // Pureza del motor: sin React, DOM ni MapLibre dentro de src/engine.
    files: ['src/engine/**/*.ts'],
    ignores: ['src/engine/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react/*', 'react-dom', 'react-dom/*', 'maplibre-gl', 'maplibre-gl/*'],
              message: 'src/engine debe ser TypeScript puro: no importar React, ReactDOM ni MapLibre.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['scripts/**/*.ts', 'src/**/*.test.ts'],
    languageOptions: {
      globals: globals.node,
    },
  },
])
