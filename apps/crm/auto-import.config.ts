import { fileURLToPath, URL } from 'node:url'

import AutoImport from 'unplugin-auto-import/vite'

// Auto-imports the APIs of Vue, Vue Router and Pinia only (ref, computed,
// useRoute, defineStore, ...). Never components or our own modules: their
// imports stay explicit, so the ESLint import boundaries still see them.
// Types (Ref, ...) are still imported explicitly with `import type`.
// Used by vite.config.ts and by the `crm` project in the root vitest.config.ts.
export const autoImport = ({ writeTypes }: { writeTypes: boolean }) => AutoImport({
  imports: ['vue', 'vue-router', 'pinia'],
  // Committed, so vue-tsc and editors see the globals on a fresh checkout.
  dts: writeTypes ? fileURLToPath(new URL('./src/auto-imports.d.ts', import.meta.url)) : false,
  dtsMode: 'overwrite',
})
