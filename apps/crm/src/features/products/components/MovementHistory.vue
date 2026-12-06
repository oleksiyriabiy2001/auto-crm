<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import PendingBadge from '@/shared/components/PendingBadge.vue'
import { formatDateTime, formatMoney, formatQuantity } from '@/shared/utils/format'
import { movementTypeLabel } from '@/shared/utils/labels'
import type { ProductDetail } from '@/shared/services/product.service'

// A product's stock movements, newest first. Cost only for roles that may
// see it.
const { movements, showCost } = defineProps<{
  movements: ProductDetail['movements']
  showCost: boolean
}>()

const { t } = useI18n()

type Movement = ProductDetail['movements'][number]

const money = (minor: number | null, currency: Movement['currency']): string => (minor === null ? '—' : formatMoney(minor, currency))

const rows = computed(() => movements.map((movement) => ({
  id: movement.id,
  pending: movement.pending,
  date: formatDateTime(movement.occurredAt),
  type: movementTypeLabel(movement.type),
  quantity: `${movement.quantityDelta > 0 ? '+' : ''}${formatQuantity(movement.quantityDelta)}`,
  quantityColour: movement.quantityDelta < 0 ? 'text-red-700' : 'text-green-700',
  price: money(movement.unitPriceMinor, movement.currency),
  cost: money(movement.unitCostMinor, movement.currency),
  note: movement.note ?? '',
})))
</script>

<template>
  <div class="rounded-xl bg-white p-4 ring-1 ring-gray-200">
    <h2 class="mb-2 font-semibold">
      {{ t('products.detail.history') }}
    </h2>
    <p
      v-if="rows.length === 0"
      class="text-sm text-gray-500"
    >
      {{ t('products.detail.noMovements') }}
    </p>
    <div
      v-else
      class="overflow-x-auto"
    >
      <table class="w-full text-sm">
        <thead class="text-left text-gray-600">
          <tr>
            <th class="py-1.5 pr-4 font-medium">
              {{ t('products.detail.columns.date') }}
            </th>
            <th class="py-1.5 pr-4 font-medium">
              {{ t('products.detail.columns.type') }}
            </th>
            <th class="py-1.5 pr-4 text-right font-medium">
              {{ t('products.detail.columns.quantity') }}
            </th>
            <th class="py-1.5 pr-4 text-right font-medium">
              {{ t('products.detail.columns.price') }}
            </th>
            <th
              v-if="showCost"
              class="py-1.5 pr-4 text-right font-medium"
            >
              {{ t('products.detail.columns.cost') }}
            </th>
            <th class="py-1.5 font-medium">
              {{ t('products.detail.columns.note') }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100">
          <tr
            v-for="row in rows"
            :key="row.id"
          >
            <td class="py-1.5 pr-4 whitespace-nowrap">
              {{ row.date }}
            </td>
            <td class="py-1.5 pr-4">
              <span class="flex flex-wrap items-center gap-2">
                {{ row.type }}
                <PendingBadge v-if="row.pending" />
              </span>
            </td>
            <td
              class="py-1.5 pr-4 text-right whitespace-nowrap"
              :class="row.quantityColour"
            >
              {{ row.quantity }}
            </td>
            <td class="py-1.5 pr-4 text-right whitespace-nowrap">
              {{ row.price }}
            </td>
            <td
              v-if="showCost"
              class="py-1.5 pr-4 text-right whitespace-nowrap"
            >
              {{ row.cost }}
            </td>
            <td class="min-w-40 py-1.5 wrap-anywhere text-gray-600">
              {{ row.note }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
