<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { reportMoney } from '../report-money'
import SummaryStrip from './SummaryStrip.vue'
import { formatQuantity } from '@/shared/utils/format'

// Stock overview: the four figures the shop's stock comes down to.
const { overview } = defineProps<{
  overview: { productCount: number, unitsOnHand: number, valueAtCostMinor: number, valueAtSaleMinor: number }
}>()

const { t } = useI18n()

const cells = computed(() => [
  { label: t('reports.overview.products'), value: formatQuantity(overview.productCount) },
  { label: t('reports.overview.units'), value: formatQuantity(overview.unitsOnHand) },
  { label: t('reports.overview.valueAtCost'), value: reportMoney(overview.valueAtCostMinor) },
  { label: t('reports.overview.valueAtSale'), value: reportMoney(overview.valueAtSaleMinor) },
])
</script>

<template>
  <SummaryStrip :cells="cells" />
</template>
