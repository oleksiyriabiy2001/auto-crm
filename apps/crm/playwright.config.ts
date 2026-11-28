import { defineConfig, devices } from '@playwright/test'

// End-to-end tests against the production build, because the service worker
// (the offline app shell) only exists in builds. `--mode development` points
// the build at local Supabase (.env.development), so run `supabase start`
// first. The tests share the seeded shop, so they run one at a time.
const PORT = 4173

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${String(PORT)}`,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `vite build --mode development && vite preview --port ${String(PORT)} --strictPort`,
    url: `http://localhost:${String(PORT)}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
})
