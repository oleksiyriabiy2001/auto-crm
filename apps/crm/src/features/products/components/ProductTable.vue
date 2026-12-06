<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import type { ProductSortKey } from '../product-filter'
import type { ProductRow } from '../product-row'
import { stockClass } from '../product-row'
import { useProductsStore } from '../products.store'
import AppButton from '@/shared/components/AppButton.vue'
import PendingBadge from '@/shared/components/PendingBadge.vue'

// Wide screens: the products as a table, sorted by a click on a column.
const { rows, restorable, busy } = defineProps<{
  rows: readonly ProductRow[]
  restorable?: boolean // deleted products, each with a restore button
  busy?: boolean
}>()
const emit = defineEmits<{ restore: [id: Id] }>()

const { t } = useI18n()
const store = useProductsStore()

const columns = computed(() => {
  const all: { key: ProductSortKey, label: string, numeric: boolean }[] = [
    { key: 'name', label: t('products.list.columns.name'), numeric: false },
    { key: 'sku', label: t('products.list.columns.sku'), numeric: false },
    { key: 'quantity', label: t('products.list.columns.quantity'), numeric: true },
    { key: 'salePrice', label: t('products.list.columns.salePrice'), numeric: true },
  ]
  return all.map((column) => {
    const sorted = store.filter.sortBy === column.key
    return {
      ...column,
      sort: sorted ? (store.filter.descending ? 'descending' as const : 'ascending' as const) : undefined,
      mark: sorted ? (store.filter.descending ? '↓' : '↑') : '',
    }
  })
})
</script>

<template>
  <table class="w-full overflow-hidden rounded-xl bg-white text-sm ring-1 ring-gray-200">
    <thead class="bg-gray-50 text-left text-gray-600">
      <tr>
        <th
          v-for="column in columns"
          :key="column.key"
          class="px-4 py-2 font-medium"
          :class="column.numeric && 'text-right'"
          :aria-sort="column.sort"
        >
          <button
            type="button"
            class="hover:text-gray-900"
            @click="store.sortBy(column.key)"
          >
            {{ column.label }} {{ column.mark }}
          </button>
        </th>
        <th
          v-if="restorable"
          class="px-4 py-2"
        />
      </tr>
    </thead>
    <tbody class="divide-y divide-gray-100">
      <tr
        v-for="row in rows"
        :key="row.id"
      >
        <td class="px-4 py-2">
          <span class="flex flex-wrap items-center gap-2">
            <RouterLink
              :to="{ name: 'product', params: { id: row.id } }"
              class="
                font-medium wrap-anywhere text-blue-700
                hover:underline
              "
            >
              {{ row.name }}
            </RouterLink>
            <PendingBadge v-if="row.pending" />
          </span>
        </td>
        <td class="px-4 py-2 wrap-anywhere text-gray-600">
          {{ row.sku ?? '—' }}
        </td>
        <td
          class="px-4 py-2 text-right whitespace-nowrap"
          :class="stockClass(row.stock)"
        >
          {{ row.quantity }}
        </td>
        <td class="px-4 py-2 text-right whitespace-nowrap">
          {{ row.price ?? '—' }}
        </td>
        <td
          v-if="restorable"
          class="px-4 py-2 text-right"
        >
          <AppButton
            variant="link"
            :disabled="busy"
            @click="emit('restore', row.id)"
          >
            {{ t('products.list.restore') }}
          </AppButton>
        </td>
      </tr>
    </tbody>
  </table>
</template>
