import type { Capability } from '@auto-crm/core'
import { can } from '@auto-crm/core'
import { createRouter, createWebHistory } from 'vue-router'

import { attentionRoutes } from '@/features/attention/attention.routes'
import { auditRoutes } from '@/features/audit/audit.routes'
import { authRoutes } from '@/features/auth/auth.routes'
import { categoriesRoutes } from '@/features/categories/categories.routes'
import { importExportRoutes } from '@/features/import-export/import-export.routes'
import { productsRoutes } from '@/features/products/products.routes'
import { reportsRoutes } from '@/features/reports/reports.routes'
import { scanRoutes } from '@/features/scan/scan.routes'
import { settingsRoutes } from '@/features/settings/settings.routes'
import { shiftRoutes } from '@/features/shift/shift.routes'
import { stocktakeRoutes } from '@/features/stocktake/stocktake.routes'
import { i18n } from '@/i18n'
import AppLayout from '@/shared/components/AppLayout.vue'
import { useSessionStore } from '@/shared/stores/session.store'

declare module 'vue-router' {
  interface RouteMeta {
    // Reachable without signing in. Every other route needs a session.
    public?: boolean
    // Only for signed-out users: a signed-in user is sent to the products.
    guestOnly?: boolean
    // Only for roles with this capability; others are sent to the products.
    capability?: Capability
    // The page's name for the browser tab and screen readers.
    title?: () => string
  }
}

// Each feature owns its routes in <feature>.routes.ts; this file only
// combines them and guards sign-in. Signed-in pages render inside AppLayout.
const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      component: AppLayout,
      children: [
        { path: '', redirect: { name: 'products' } },
        ...productsRoutes,
        ...scanRoutes,
        ...shiftRoutes,
        ...stocktakeRoutes,
        ...reportsRoutes,
        ...importExportRoutes,
        ...categoriesRoutes,
        ...attentionRoutes,
        ...auditRoutes,
        ...settingsRoutes,
      ],
    },
    ...authRoutes,
    {
      path: '/:pathMatch(.*)*',
      redirect: { name: 'products' },
    },
  ],
})

router.beforeEach((to) => {
  const session = useSessionStore()
  if (!to.meta.public && !session.isSignedIn) {
    return { name: 'login', query: to.fullPath === '/' ? {} : { redirect: to.fullPath } }
  }
  if (to.meta.guestOnly && session.isSignedIn) {
    return { name: 'products' }
  }
  if (to.meta.capability && !(session.role && can(session.role, to.meta.capability))) {
    return { name: 'products' }
  }
  return true
})

// "Товари · Auto CRM"; a page without a title gets the app name.
router.afterEach((to) => {
  const app = i18n.global.t('app.title')
  document.title = to.meta.title ? `${to.meta.title()} · ${app}` : app
})

export default router
