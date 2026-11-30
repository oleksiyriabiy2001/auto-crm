<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { formatMoney, formatQuantity } from '@/shared/format'

// Stock overview as stat tiles: the numbers are the message, so no chart.
const { overview } = defineProps<{
  overview: { productCount: number, unitsOnHand: number, valueAtCostMinor: number, valueAtSaleMinor: number }
}>()

const { t } = useI18n()
</script>

<template>
  <dl
    class="
      grid grid-cols-2 gap-3
      md:grid-cols-4
    "
  >
    <div class="rounded-xl bg-white p-4 ring-1 ring-gray-200">
      <dt class="text-sm text-gray-600">
        {{ t('reports.overview.products') }}
      </dt>
      <dd class="mt-1 text-2xl font-semibold">
        {{ formatQuantity(overview.productCount) }}
      </dd>
    </div>
    <div class="rounded-xl bg-white p-4 ring-1 ring-gray-200">
      <dt class="text-sm text-gray-600">
        {{ t('reports.overview.units') }}
      </dt>
      <dd class="mt-1 text-2xl font-semibold">
        {{ formatQuantity(overview.unitsOnHand) }}
      </dd>
    </div>
    <div class="rounded-xl bg-white p-4 ring-1 ring-gray-200">
      <dt class="text-sm text-gray-600">
        {{ t('reports.overview.valueAtCost') }}
      </dt>
      <dd class="mt-1 text-2xl font-semibold wrap-anywhere">
        {{ formatMoney(overview.valueAtCostMinor, 'UAH') }}
      </dd>
    </div>
    <div class="rounded-xl bg-white p-4 ring-1 ring-gray-200">
      <dt class="text-sm text-gray-600">
        {{ t('reports.overview.valueAtSale') }}
      </dt>
      <dd class="mt-1 text-2xl font-semibold wrap-anywhere">
        {{ formatMoney(overview.valueAtSaleMinor, 'UAH') }}
      </dd>
    </div>
  </dl>
</template>
