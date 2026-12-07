<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { idleStock } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import PriceReviewRow from './PriceReviewRow.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import SegmentedControl from '@/shared/components/SegmentedControl.vue'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { serviceErrorMessage } from '@/shared/utils/labels'
import { reportService } from '@/shared/services/report.service'

// Products in stock that nobody sold, received, adjusted or edited for a while:
// their sale price is the likeliest to be out of date. The list is fixed when
// it opens or the period changes, so a row stays after its price is saved
// (saving touches the product, which would take it off the live list).
const { t } = useI18n()
const data = useLiveQuery(() => reportService.load())

const days = ref<'30' | '60' | '90'>('30')
const dayOptions = computed(() => (['30', '60', '90'] as const).map((value) => ({ value, label: t('stocktake.prices.daysOption', { days: value }) })))

const shown = ref<{ id: Id, lastSaleAt: string | null }[] | null>(null)
watch([days, () => data.data.value === undefined], ([period, loading]) => {
  const current = data.data.value
  if (loading || !current) return
  shown.value = idleStock(current.products, current.movements, Number(period), new Date())
    .map(({ product, lastSaleAt }) => ({ id: product.id, lastSaleAt }))
}, { immediate: true })

// Live products, so a saved price shows at once; a product deleted meanwhile drops out.
const rows = computed(() => {
  const products = new Map((data.data.value?.products ?? []).map((product) => [product.id, product]))
  return (shown.value ?? []).flatMap(({ id, lastSaleAt }) => {
    const product = products.get(id)
    return product ? [{ product, lastSaleAt }] : []
  })
})
const loadError = computed(() => (data.error.value ? serviceErrorMessage(data.error.value) : null))
</script>

<template>
  <section class="space-y-3">
    <p class="text-sm text-ink-muted">
      {{ t('stocktake.prices.intro') }}
    </p>
    <SegmentedControl
      v-model="days"
      :options="dayOptions"
      :label="t('stocktake.prices.days')"
    />
    <ErrorAlert v-if="loadError">
      {{ loadError }}
    </ErrorAlert>
    <template v-else-if="shown !== null">
      <p class="text-sm text-ink-muted">
        {{ t('stocktake.prices.count', { count: rows.length, days }) }}
      </p>
      <ul
        v-if="rows.length > 0"
        class="divide-y divide-line-soft rounded-xl bg-surface ring-1 ring-line"
      >
        <PriceReviewRow
          v-for="row in rows"
          :key="row.product.id"
          :product="row.product"
          :last-sale-at="row.lastSaleAt"
        />
      </ul>
    </template>
  </section>
</template>
