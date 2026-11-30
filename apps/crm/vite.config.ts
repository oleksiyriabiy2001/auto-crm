import { fileURLToPath, URL } from 'node:url'

import VueI18nPlugin from '@intlify/unplugin-vue-i18n/vite'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import vueDevTools from 'vite-plugin-vue-devtools'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    vueJsx(),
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
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png'],
      workbox: {
        // wasm: the camera's barcode reader, so camera scanning works offline.
        globPatterns: ['**/*.{js,css,html,ico,png,webmanifest,wasm}'],
      },
      manifest: {
        name: 'Auto CRM',
        short_name: 'Auto CRM',
        lang: 'uk',
        display: 'standalone',
        // Neutral placeholders until the design pass: the brand is undecided.
        theme_color: '#4b5563',
        background_color: '#f9fafb',
        // Placeholder icons ("AC" on gray), to be replaced by the real logo.
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
