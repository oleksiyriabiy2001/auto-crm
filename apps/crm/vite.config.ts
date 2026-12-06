import { fileURLToPath, URL } from 'node:url'

import VueI18nPlugin from '@intlify/unplugin-vue-i18n/vite'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import vueDevTools from 'vite-plugin-vue-devtools'

import { autoImport } from './auto-import.config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    vueJsx(),
    autoImport({ writeTypes: true }),
    vueDevTools(),
    tailwindcss(),
    // Precompiles locale JSON at build time, so the app ships the smaller
    // runtime-only vue-i18n build with no message compiler (and no eval).
    VueI18nPlugin({
      include: [fileURLToPath(new URL('./src/i18n/locales/**', import.meta.url))],
    }),
    // The app shell (SPEC "App shell and scanning offline"): a service worker
    // precaches the build, so the app opens with no network. Only the build is
    // cached; backend calls always go to the network. A new version takes
    // over on the next start or reload, never mid-task: the app does not import
    // `virtual:pwa-register`, which would reload open tabs.
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      workbox: {
        // wasm: the camera's barcode reader, so camera scanning works offline.
        // woff2: the app's font (Onest).
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest,wasm,woff2}'],
      },
      manifest: {
        name: 'Auto CRM',
        short_name: 'Auto CRM',
        lang: 'uk',
        display: 'standalone',
        // The graphite of the sidebar (--color-rail) and the blue-grey ground
        // (--color-ground) from src/styles/main.css.
        theme_color: '#1e2430',
        background_color: '#e9eef6',
        // Rendered from src/assets/brand/logo-mark.svg by `pnpm icons`.
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
    // Uploads source maps to Sentry (src/plugins/sentry.plugin.ts) so stack
    // traces are readable, and injects the release (the commit) into the
    // app. Runs only where SENTRY_AUTH_TOKEN is set: the staging deploy job.
    // Source maps never ship: they go to Sentry and are left out of dist.
    // Must stay the last plugin.
    sentryVitePlugin({
      disable: !process.env.SENTRY_AUTH_TOKEN,
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      authToken: process.env.SENTRY_AUTH_TOKEN,
      // The organization stores its data in the EU.
      url: 'https://de.sentry.io',
      telemetry: false,
      release: { name: process.env.GITHUB_SHA },
      sourcemaps: { delete: true },
      // Fail the deploy when the upload fails (for example an expired token).
      // Without this handler Vite reports the error but still finishes the
      // build, and the deploy would go out with unreadable stack traces.
      errorHandler: (error) => {
        throw error
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
