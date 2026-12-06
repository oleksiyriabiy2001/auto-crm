import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

import { autoImport } from './apps/crm/auto-import.config'

// One runner for the whole workspace. Each package is a Vitest project, so
// `pnpm test` runs everything and `pnpm test --project core` runs one package.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'core',
          root: 'packages/core',
          include: ['src/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'adapter-supabase',
          root: 'packages/adapter-supabase',
          include: ['src/**/*.test.ts', 'provisioning/**/*.test.ts'],
          // Run against local Supabase by `pnpm test:contract`.
          exclude: ['**/*.contract.test.ts'],
          environment: 'node',
        },
      },
      {
        resolve: {
          alias: { '@': fileURLToPath(new URL('apps/crm/src', import.meta.url)) },
        },
        // The app's Vue, Vue Router and Pinia auto-imports; vite.config.ts writes the types.
        plugins: [autoImport({ writeTypes: false })],
        test: {
          name: 'crm',
          root: 'apps/crm',
          include: ['src/**/*.test.ts'],
          environment: 'node',
        },
      },
    ],
  },
})
