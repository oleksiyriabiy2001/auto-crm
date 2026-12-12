import type { RouteRecordRaw } from 'vue-router'

import SettingsView from './SettingsView.vue'
import { i18n } from '@/i18n'

export const settingsRoutes: RouteRecordRaw[] = [
  {
    path: '/settings',
    name: 'settings',
    component: SettingsView,
    meta: { capability: 'manageSettings', title: () => i18n.global.t('settings.title') },
  },
]
