import type { RouteRecordRaw } from 'vue-router'

import AuditLogView from './AuditLogView.vue'
import { i18n } from '@/i18n'

export const auditRoutes: RouteRecordRaw[] = [
  {
    // ?product=<id> shows one product's history.
    path: '/audit',
    name: 'audit',
    component: AuditLogView,
    meta: { capability: 'viewReports', title: () => i18n.global.t('audit.title') },
  },
]
