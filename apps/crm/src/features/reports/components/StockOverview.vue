<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { formatMoney, formatQuantity } from '@/shared/utils/format'

// Stock overview as stat tiles: the numbers are the message, so no chart.
const { overview } = defineProps<{
  overview: { productCount: number, unitsOnHand: number, valueAtCostMinor: number, valueAtSaleMinor: number }
}>()

const { t } = useI18n()

// Money can be long, so those tiles wrap.
const tiles = computed(() => [
  { label: t('reports.overview.products'), value: formatQuantity(overview.productCount), money: false },
  { label: t('reports.overview.units'), value: formatQuantity(overview.unitsOnHand), money: false },
  { label: t('reports.overview.valueAtCost'), value: formatMoney(overview.valueAtCostMinor, 'UAH'), money: true },
  { label: t('reports.overview.valueAtSale'), value: formatMoney(overview.valueAtSaleMinor, 'UAH'), money: true },
])
</script>

<template>
  <dl
    class="
      grid grid-cols-2 gap-3
      md:grid-cols-4
    "
  >
    <div
      v-for="tile in tiles"
      :key="tile.label"
      class="rounded-xl bg-white p-4 ring-1 ring-gray-200"
    >
      <dt class="text-sm text-gray-600">
        {{ tile.label }}
      </dt>
      <dd
        class="mt-1 text-2xl font-semibold"
        :class="tile.money && 'wrap-anywhere'"
      >
        {{ tile.value }}
      </dd>
    </div>
  </dl>
</template>
