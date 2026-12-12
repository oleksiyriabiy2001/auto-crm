import type { RouteRecordRaw } from 'vue-router'

import DailySalesView from './DailySalesView.vue'
import ReportsView from './ReportsView.vue'
import ShiftsReportView from './ShiftsReportView.vue'
import { i18n } from '@/i18n'

export const reportsRoutes: RouteRecordRaw[] = [
  {
    path: '/reports',
    name: 'reports',
    component: ReportsView,
    meta: { capability: 'viewReports', title: () => i18n.global.t('reports.title') },
  },
  {
    path: '/reports/daily',
    name: 'daily-report',
    component: DailySalesView,
    meta: { capability: 'viewReports', title: () => i18n.global.t('reports.daily.title') },
  },
  {
    path: '/reports/shifts',
    name: 'shifts-report',
    component: ShiftsReportView,
    meta: { capability: 'viewReports', title: () => i18n.global.t('reports.shifts.title') },
  },
]
