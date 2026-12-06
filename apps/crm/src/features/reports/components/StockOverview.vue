<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { formatMoney, formatQuantity } from '@/shared/utils/format'

// Stock overview as one summary strip, ruled like the report tables below it:
// two cells per row, four once the strip is wide enough (a container query, so
// the open sidebar counts).
const { overview } = defineProps<{
  overview: { productCount: number, unitsOnHand: number, valueAtCostMinor: number, valueAtSaleMinor: number }
}>()

const { t } = useI18n()

// Intl keeps a money value on one line with no-break spaces. In a narrow cell
// it may still break, but only before the currency ("25 040,00 / грн"),
// never inside a word.
const money = (minor: number): string => formatMoney(minor, 'UAH').replace(/[  ](?=\D+$)/u, ' ')

const cells = computed(() => [
  { label: t('reports.overview.products'), value: formatQuantity(overview.productCount) },
  { label: t('reports.overview.units'), value: formatQuantity(overview.unitsOnHand) },
  { label: t('reports.overview.valueAtCost'), value: money(overview.valueAtCostMinor) },
  { label: t('reports.overview.valueAtSale'), value: money(overview.valueAtSaleMinor) },
])
</script>

<template>
  <div class="@container">
    <dl
      class="
        grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line ring-1 ring-line
        @3xl:grid-cols-4
      "
    >
      <div
        v-for="cell in cells"
        :key="cell.label"
        class="bg-surface px-4 py-3"
      >
        <dt class="text-sm text-ink-muted">
          {{ cell.label }}
        </dt>
        <dd class="mt-0.5 text-lg font-bold tracking-tight">
          {{ cell.value }}
        </dd>
      </div>
    </dl>
  </div>
</template>
