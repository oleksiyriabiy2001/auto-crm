import type { RouteRecordRaw } from 'vue-router'

import NeedsAttentionView from './NeedsAttentionView.vue'
import { i18n } from '@/i18n'

export const attentionRoutes: RouteRecordRaw[] = [
  {
    path: '/attention',
    name: 'attention',
    component: NeedsAttentionView,
    meta: { title: () => i18n.global.t('attention.title') },
  },
]
