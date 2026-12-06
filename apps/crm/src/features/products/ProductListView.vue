<script setup lang="ts">
import { Plus } from '@lucide/vue'
import type { Id } from '@auto-crm/core'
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
import { useNotice } from '@/shared/composables/useNotice'
import { formatQuantity } from '@/shared/utils/format'
import { serviceErrorMessage } from '@/shared/utils/labels'
import { categoryService } from '@/shared/services/category.service'
import { productService } from '@/shared/services/product.service'

// INV-1: the product list with search, filters and sorting. INV-5: admins
// switch to deleted products and restore them.
const { t } = useI18n()
const can = useCan()
const store = useProductsStore()
const notice = useNotice()

const live = useLiveQuery(() => productService.list())
const deleted = useLiveQuery(() => productService.listDeleted())
const categories = useLiveQuery(() => categoryService.list())

const canRestore = computed(() => can('deleteProduct'))
const showingDeleted = computed(() => store.showDeleted && canRestore.value)
const source = computed(() => (showingDeleted.value ? deleted : live))
const categoryOptions = computed(() => (categories.data.value ?? []).map((category) => ({ id: category.id, label: category.path.join(' / ') })))
const rows = computed(() => filterProducts(source.value.data.value ?? [], store.filter, categories.data.value ?? []).map(toProductRow))
const loading = computed(() => source.value.data.value === undefined)
const countLabel = computed(() => (source.value.data.value ? t('products.list.count', { count: formatQuantity(source.value.data.value.length) }) : null))
const emptyMessage = computed(() => (source.value.data.value?.length === 0 ? t('products.list.empty') : t('products.list.noMatches')))

const loadError = computed(() => (source.value.error.value ? serviceErrorMessage(source.value.error.value) : null))
const actionError = ref<string | null>(null)
const busy = ref(false)

const restore = async (id: Id) => {
  actionError.value = null
  busy.value = true
  try {
    const name = deleted.data.value?.find((product) => product.id === id)?.name ?? ''
    await productService.restore(id)
    // The row leaves this list, so say where it went.
    notice.notify('success', t('products.list.restoredNotice', { name }))
  } catch (error) {
    actionError.value = serviceErrorMessage(error)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-center gap-x-4 gap-y-3">
      <h1 class="text-2xl font-bold tracking-tight">
        {{ t('products.list.title') }}
      </h1>
      <span
        v-if="countLabel"
        class="text-sm text-ink-subtle"
      >{{ countLabel }}</span>
      <div
        v-if="canRestore"
        class="flex rounded-md border border-line bg-surface p-0.5 text-sm"
        role="group"
        :aria-label="t('products.list.show')"
      >
        <button
          type="button"
          class="rounded-sm px-3 py-1 font-medium transition-colors duration-150"
          :class="!store.showDeleted ? 'bg-accent-tint text-accent' : `
            text-ink-muted
            hover:text-ink
          `"
          :aria-pressed="!store.showDeleted"
          @click="store.showDeleted = false"
        >
          {{ t('products.list.active') }}
        </button>
        <button
          type="button"
          class="rounded-sm px-3 py-1 font-medium transition-colors duration-150"
          :class="store.showDeleted ? 'bg-accent-tint text-accent' : `
            text-ink-muted
            hover:text-ink
          `"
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
        <Plus :size="18" />
        {{ t('products.list.add') }}
      </AppButton>
    </div>

    <ProductFilters :categories="categoryOptions" />

    <ErrorAlert v-if="loadError || actionError">
      {{ loadError ?? actionError }}
    </ErrorAlert>
    <p
      v-else-if="loading"
      class="text-ink-subtle"
    >
      {{ t('products.list.loading') }}
    </p>
    <p
      v-else-if="rows.length === 0"
      class="rounded-lg bg-surface p-6 text-center text-ink-subtle ring-1 ring-line"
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
