import type { RouteRecordRaw } from 'vue-router'

import ImportExportView from './ImportExportView.vue'
import { i18n } from '@/i18n'

export const importExportRoutes: RouteRecordRaw[] = [
  {
    path: '/import-export',
    name: 'import-export',
    component: ImportExportView,
    meta: { capability: 'importExport', title: () => i18n.global.t('importExport.title') },
  },
]
