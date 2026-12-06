import { defineStore } from 'pinia'
import { reactive, shallowRef } from 'vue'

import type { ProductFilter, ProductSortKey } from './product-filter'
import { DEFAULT_PRODUCT_FILTER } from './product-filter'

// The product list's search, filters and sort, kept while the user opens a
// product and comes back.
export const useProductsStore = defineStore('products', () => {
  // The controls edit its fields in place.
  const filter = reactive<ProductFilter>({ ...DEFAULT_PRODUCT_FILTER })
  const showDeleted = shallowRef(false)

  // A second click on the same column reverses the order.
  const sortBy = (key: ProductSortKey): void => {
    filter.descending = filter.sortBy === key ? !filter.descending : false
    filter.sortBy = key
  }

  return { filter, showDeleted, sortBy }
})
