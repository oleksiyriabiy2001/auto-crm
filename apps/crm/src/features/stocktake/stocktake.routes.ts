import type { RouteRecordRaw } from 'vue-router'

import StocktakeView from './StocktakeView.vue'
import { i18n } from '@/i18n'

export const stocktakeRoutes: RouteRecordRaw[] = [
  {
    path: '/stocktake',
    name: 'stocktake',
    component: StocktakeView,
    meta: { capability: 'adjustStock', title: () => i18n.global.t('stocktake.title') },
  },
]
