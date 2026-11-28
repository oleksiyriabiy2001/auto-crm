import type { RouteRecordRaw } from 'vue-router'

import CategoriesView from './CategoriesView.vue'
import { i18n } from '@/i18n'

export const categoriesRoutes: RouteRecordRaw[] = [
  {
    path: '/categories',
    name: 'categories',
    component: CategoriesView,
    meta: { capability: 'manageCategories', title: () => i18n.global.t('categories.title') },
  },
]
