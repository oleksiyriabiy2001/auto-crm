import type { RouteRecordRaw } from 'vue-router'

import ScanView from './ScanView.vue'
import { i18n } from '@/i18n'

export const scanRoutes: RouteRecordRaw[] = [
  {
    path: '/scan',
    name: 'scan',
    component: ScanView,
    meta: { capability: 'scan', title: () => i18n.global.t('scan.title') },
  },
]
