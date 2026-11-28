import type { RouteRecordRaw } from 'vue-router'

import ProductDetailView from './ProductDetailView.vue'
import ProductFormView from './ProductFormView.vue'
import ProductListView from './ProductListView.vue'
import { i18n } from '@/i18n'

export const productsRoutes: RouteRecordRaw[] = [
  {
    path: '/products',
    name: 'products',
    component: ProductListView,
    meta: { title: () => i18n.global.t('products.list.title') },
  },
  {
    path: '/products/new',
    name: 'product-new',
    component: ProductFormView,
    meta: { title: () => i18n.global.t('products.form.createTitle') },
  },
  {
    path: '/products/:id',
    name: 'product',
    component: ProductDetailView,
    meta: { title: () => i18n.global.t('products.detail.title') },
  },
  {
    path: '/products/:id/edit',
    name: 'product-edit',
    component: ProductFormView,
    meta: { capability: 'editProduct', title: () => i18n.global.t('products.form.editTitle') },
  },
]
