import * as Sentry from '@sentry/vue'
import type { Plugin } from 'vue'
import { z } from 'zod'

import type { SyncProblem } from '@/sync/sync-engine'
import type { MonitoredShop } from '@/sync/sync.service'

// Error tracking (SPEC "Operations"): the only module that imports Sentry.
// Off unless the build sets VITE_SENTRY_DSN, so `pnpm dev`, unit tests and
// end-to-end tests send nothing. Reports carry ids, operation types and
// error details, never shop data: no product names, notes, emails or IPs.

const EnvSchema = z.object({
  VITE_SENTRY_DSN: z.url().optional(),
  VITE_SENTRY_ENVIRONMENT: z.string().min(1).default('development'),
})

let enabled = false

// A Vue plugin: Sentry's Vue integration installs itself as the app's error
// handler, so component errors are reported too.
export const sentryPlugin: Plugin = (app) => {
  const env = EnvSchema.parse(import.meta.env)
  if (env.VITE_SENTRY_DSN === undefined) return
  Sentry.init({
    app,
    dsn: env.VITE_SENTRY_DSN,
    environment: env.VITE_SENTRY_ENVIRONMENT,
    // The release (commit SHA) is injected at build time by the Sentry Vite
    // plugin, together with the source maps it uploads.
    // Shops are often offline: reports wait in IndexedDB until the next
    // connection or app start.
    transport: (options) => Sentry.makeBrowserOfflineTransport(Sentry.makeFetchTransport)({ ...options, flushAtStartup: true }),
    dataCollection: {
      userInfo: false,
      cookies: false,
      // Browser and OS help with camera, barcode reader and storage bugs.
      httpHeaders: { request: { allow: ['User-Agent'] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    },
    integrations: (defaults) => [
      // Console output is the developer's, and clicked elements' text and
      // Supabase request URLs can hold product names and search terms.
      // Route changes stay: they show which screen the user was on.
      ...defaults.filter((integration) => !['Console', 'Breadcrumbs', 'Vue'].includes(integration.name)),
      Sentry.breadcrumbsIntegration({ dom: false, fetch: false, xhr: false }),
      // Component props hold products and forms.
      Sentry.vueIntegration({ app, attachProps: false }),
    ],
  })
  enabled = true
}

export const setMonitoringShop = (shop: MonitoredShop | null): void => {
  if (!enabled) return
  Sentry.setUser(shop && { id: shop.userId })
  Sentry.setTags({ tenant: shop?.tenantId, role: shop?.role })
}

export const reportSyncProblem = (problem: SyncProblem): void => {
  if (!enabled) return
  if (problem.kind === 'syncFailed') {
    Sentry.captureException(problem.error, { tags: { area: 'sync' } })
    return
  }
  // One issue per kind of refusal, counting how often shops run into it.
  Sentry.captureMessage('Operation rejected', {
    level: 'warning',
    tags: { area: 'sync', operation: problem.operationType, reason: problem.reason },
    fingerprint: ['operation-rejected', problem.operationType, problem.reason],
  })
}
