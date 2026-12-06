<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'

import ProductCards from './components/ProductCards.vue'
import ProductFilters from './components/ProductFilters.vue'
import ProductTable from './components/ProductTable.vue'
import { filterProducts } from './product-filter'
import { toProductRow } from './product-row'
import { useProductsStore } from './products.store'
import AppButton from '@/shared/components/AppButton.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useCan } from '@/shared/composables/useCan'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { serviceErrorMessage } from '@/shared/labels'
import { categoryService } from '@/shared/services/category.service'
import { productService } from '@/shared/services/product.service'

// INV-1: the product list with search, filters and sorting. INV-5: admins
// switch to deleted products and restore them.
const { t } = useI18n()
const can = useCan()
const store = useProductsStore()

const live = useLiveQuery(() => productService.list())
const deleted = useLiveQuery(() => productService.listDeleted())
const categories = useLiveQuery(() => categoryService.list())

const canRestore = computed(() => can('deleteProduct'))
const showingDeleted = computed(() => store.showDeleted && canRestore.value)
const source = computed(() => (showingDeleted.value ? deleted : live))
const categoryOptions = computed(() => (categories.data.value ?? []).map((category) => ({ id: category.id, label: category.path.join(' / ') })))
const rows = computed(() => filterProducts(source.value.data.value ?? [], store.filter, categories.data.value ?? []).map(toProductRow))
const loading = computed(() => source.value.data.value === undefined)
const emptyMessage = computed(() => (source.value.data.value?.length === 0 ? t('products.list.empty') : t('products.list.noMatches')))

const loadError = computed(() => (source.value.error.value ? serviceErrorMessage(source.value.error.value) : null))
const actionError = shallowRef<string | null>(null)
const busy = shallowRef(false)

const restore = async (id: Id) => {
  actionError.value = null
  busy.value = true
  try {
    await productService.restore(id)
  } catch (error) {
    actionError.value = serviceErrorMessage(error)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-center gap-4">
      <h1 class="text-2xl font-semibold">
        {{ t('products.list.title') }}
      </h1>
      <div
        v-if="canRestore"
        class="flex rounded-lg border border-gray-300 bg-white p-0.5 text-sm"
        role="group"
        :aria-label="t('products.list.show')"
      >
        <button
          type="button"
          class="rounded-md px-3 py-1"
          :class="!store.showDeleted ? 'bg-gray-900 text-white' : 'text-gray-700'"
          :aria-pressed="!store.showDeleted"
          @click="store.showDeleted = false"
        >
          {{ t('products.list.active') }}
        </button>
        <button
          type="button"
          class="rounded-md px-3 py-1"
          :class="store.showDeleted ? 'bg-gray-900 text-white' : 'text-gray-700'"
          :aria-pressed="store.showDeleted"
          @click="store.showDeleted = true"
        >
          {{ t('products.list.deleted') }}
        </button>
      </div>
      <AppButton
        v-if="can('createProduct')"
        :to="{ name: 'product-new' }"
        class="ml-auto"
      >
        {{ t('products.list.add') }}
      </AppButton>
    </div>

    <ProductFilters :categories="categoryOptions" />

    <ErrorAlert v-if="loadError || actionError">
      {{ loadError ?? actionError }}
    </ErrorAlert>
    <p
      v-else-if="loading"
      class="text-gray-500"
    >
      {{ t('products.list.loading') }}
    </p>
    <p
      v-else-if="rows.length === 0"
      class="rounded-lg bg-white p-6 text-center text-gray-500 ring-1 ring-gray-200"
    >
      {{ emptyMessage }}
    </p>

    <template v-else>
      <ProductTable
        class="
          hidden
          md:table
        "
        :rows="rows"
        :restorable="showingDeleted"
        :busy="busy"
        @restore="restore"
      />
      <ProductCards
        class="md:hidden"
        :rows="rows"
        :restorable="showingDeleted"
        :busy="busy"
        @restore="restore"
      />
    </template>
  </section>
</template>
