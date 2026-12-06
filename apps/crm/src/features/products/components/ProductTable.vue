<script setup lang="ts">
import { ArrowDown, ArrowUp } from '@lucide/vue'
import type { Id } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import type { ProductSortKey } from '../product-filter'
import type { ProductRow } from '../product-row'
import { stockClass } from '../product-row'
import { useProductsStore } from '../products.store'
import AppButton from '@/shared/components/AppButton.vue'
import PendingBadge from '@/shared/components/PendingBadge.vue'
import PlateCode from '@/shared/components/PlateCode.vue'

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
    { key: 'sku', label: t('products.list.columns.sku'), numeric: false },
    { key: 'name', label: t('products.list.columns.name'), numeric: false },
    { key: 'quantity', label: t('products.list.columns.quantity'), numeric: true },
    { key: 'salePrice', label: t('products.list.columns.salePrice'), numeric: true },
  ]
  return all.map((column) => {
    const sorted = store.filter.sortBy === column.key
    return {
      ...column,
      sort: sorted ? (store.filter.descending ? 'descending' as const : 'ascending' as const) : undefined,
    }
  })
})
</script>

<template>
  <table class="w-full overflow-hidden rounded-xl bg-surface text-sm ring-1 ring-line">
    <thead class="bg-surface-muted text-left text-xs text-accent">
      <tr>
        <th
          v-for="column in columns"
          :key="column.key"
          class="px-4 py-2.5 font-semibold"
          :class="column.numeric && 'text-right'"
          :aria-sort="column.sort"
        >
          <button
            type="button"
            class="
              inline-flex items-center gap-1
              hover:text-accent-hover
            "
            @click="store.sortBy(column.key)"
          >
            {{ column.label }}
            <ArrowDown
              v-if="column.sort === 'descending'"
              :size="14"
            />
            <ArrowUp
              v-else-if="column.sort === 'ascending'"
              :size="14"
            />
          </button>
        </th>
        <th
          v-if="restorable"
          class="px-4 py-2"
        />
      </tr>
    </thead>
    <tbody class="divide-y divide-line-soft">
      <tr
        v-for="row in rows"
        :key="row.id"
        class="hover:bg-surface-muted"
      >
        <td class="w-px px-4 py-2">
          <PlateCode
            v-if="row.sku"
            :code="row.sku"
          />
          <span
            v-else
            class="text-ink-subtle"
          >—</span>
        </td>
        <td class="px-4 py-2">
          <span class="flex flex-wrap items-center gap-2">
            <RouterLink
              :to="{ name: 'product', params: { id: row.id } }"
              class="
                font-medium wrap-anywhere text-ink
                hover:text-accent hover:underline
              "
            >
              {{ row.name }}
            </RouterLink>
            <PendingBadge v-if="row.pending" />
          </span>
        </td>
        <td class="px-4 py-2 text-right whitespace-nowrap">
          <span
            class="font-semibold"
            :class="stockClass(row.stock)"
          >{{ row.amount }}</span>
          <span class="ml-1 text-xs text-ink-subtle">{{ row.unit }}</span>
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
