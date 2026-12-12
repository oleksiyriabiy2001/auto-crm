<script setup lang="ts">
import { CalendarDays, Wallet } from '@lucide/vue'
import type { Id, ReportBucket } from '@auto-crm/core'
import { dataQuality, dayInZone, lowStock, movementsByPeriod, productsInCategory, slowStock, stockOverview, topMovers } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import MovementsChart from './components/MovementsChart.vue'
import ProductReport from './components/ProductReport.vue'
import StockOverview from './components/StockOverview.vue'
import { addDays } from './days'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import AppSelect from '@/shared/components/AppSelect.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { formatDay, formatQuantity, SHOP_TIME_ZONE } from '@/shared/utils/format'
import { serviceErrorMessage, unitLabel } from '@/shared/utils/labels'
import type { ProductView } from '@/shared/services/product.service'
import { reportService } from '@/shared/services/report.service'
import { settingsService } from '@/shared/services/settings.service'

// SPEC "Analytics" (admins; the route checks the role): reports computed on
// this device from the local ledger, so they work offline. Each report is its
// own computed, so a filter recomputes only the reports that use it.
const TOP_MOVERS = 20
const DEFAULT_DAYS = 84 // twelve weeks

const { t } = useI18n()
const data = useLiveQuery(() => reportService.load())
const settings = useLiveQuery(() => settingsService.get())
const shiftsEnabled = computed(() => settings.data.value?.shiftsEnabled ?? false)

const today = dayInZone(new Date().toISOString(), SHOP_TIME_ZONE)

// The controls edit it in place; each report reads only the fields it needs.
const filter = reactive<{ from: string, to: string, bucket: ReportBucket, categoryId: Id | null, slowDays: string }>({
  from: addDays(today, -DEFAULT_DAYS),
  to: today,
  bucket: 'week',
  categoryId: null,
  slowDays: '90',
})

const rangeError = computed(() => (filter.from === '' || filter.to === '' || filter.from > filter.to ? t('reports.filters.badRange') : null))
const range = computed(() => ({ from: filter.from, to: filter.to }))
const slowDaysNumber = computed(() => {
  const days = Number(filter.slowDays)
  return Number.isInteger(days) && days > 0 ? days : 90
})

const categoryOptions = computed(() => (data.data.value?.categories ?? []).map((category) => ({ id: category.id, label: category.path.join(' / ') })))
const products = computed(() => (data.data.value ? productsInCategory(data.data.value.products, data.data.value.categories, filter.categoryId) : []))
const movements = computed(() => {
  const ids = new Set(products.value.map((product) => product.id))
  return (data.data.value?.movements ?? []).filter((movement) => filter.categoryId === null || ids.has(movement.productId))
})

const withUnit = (product: ProductView, quantity: number): string => `${formatQuantity(quantity)} ${unitLabel(product.unit)}`

const overview = computed(() => stockOverview(products.value))
const periods = computed(() => (rangeError.value ? [] : movementsByPeriod(movements.value, range.value, filter.bucket, SHOP_TIME_ZONE)))
const low = computed(() => lowStock(products.value, data.data.value?.defaultMinStock ?? null).map((product) => ({
  id: product.id,
  name: product.name,
  value: product.lowStockThreshold === null
    ? withUnit(product, product.quantity)
    : t('reports.low.ofMin', { quantity: withUnit(product, product.quantity), min: formatQuantity(product.lowStockThreshold) }),
  tone: product.quantity < 0 ? 'negative' as const : 'low' as const,
})))
const movers = computed(() => (rangeError.value ? [] : topMovers(products.value, movements.value, range.value, SHOP_TIME_ZONE, TOP_MOVERS))
  .map(({ product, outgoing }) => ({ id: product.id, name: product.name, value: withUnit(product, outgoing) })))
const slow = computed(() => slowStock(products.value, movements.value, slowDaysNumber.value, new Date())
  .map(({ product, lastOutgoingAt }) => ({
    id: product.id,
    name: product.name,
    value: lastOutgoingAt === null ? t('reports.slow.never') : formatDay(dayInZone(lastOutgoingAt, SHOP_TIME_ZONE)),
  })))
const loadError = computed(() => (data.error.value ? serviceErrorMessage(data.error.value) : null))

const quality = computed(() => {
  const result = dataQuality(products.value)
  const rows = (list: ProductView[], value: (product: ProductView) => string, tone?: 'negative') =>
    list.map((product) => ({ id: product.id, name: product.name, value: value(product), tone }))
  return {
    negative: rows(result.negative, (product) => withUnit(product, product.quantity), 'negative'),
    noBarcode: rows(result.noBarcode, (product) => product.sku ?? ''),
    noPrice: rows(result.noPrice, (product) => product.sku ?? ''),
  }
})
</script>

<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-bold tracking-tight">
        {{ t('reports.title') }}
      </h1>
      <div class="flex flex-wrap gap-2">
        <AppButton
          v-if="shiftsEnabled"
          variant="secondary"
          :to="{ name: 'shifts-report' }"
        >
          <Wallet />
          {{ t('reports.shifts.title') }}
        </AppButton>
        <AppButton
          variant="secondary"
          :to="{ name: 'daily-report' }"
        >
          <CalendarDays />
          {{ t('reports.daily.title') }}
        </AppButton>
      </div>
    </div>
    <p class="text-sm text-ink-muted">
      {{ t('reports.hint') }}
    </p>

    <div class="flex flex-wrap items-end gap-3">
      <label class="block">
        <span class="mb-1 block text-sm font-medium">{{ t('reports.filters.from') }}</span>
        <AppInput
          v-model="filter.from"
          type="date"
          :invalid="rangeError !== null"
        />
      </label>
      <label class="block">
        <span class="mb-1 block text-sm font-medium">{{ t('reports.filters.to') }}</span>
        <AppInput
          v-model="filter.to"
          type="date"
          :invalid="rangeError !== null"
        />
      </label>
      <label class="block">
        <span class="mb-1 block text-sm font-medium">{{ t('reports.filters.bucket') }}</span>
        <AppSelect v-model="filter.bucket">
          <option value="week">
            {{ t('reports.filters.week') }}
          </option>
          <option value="month">
            {{ t('reports.filters.month') }}
          </option>
        </AppSelect>
      </label>
      <label class="block max-w-full min-w-0">
        <span class="mb-1 block text-sm font-medium">{{ t('reports.filters.category') }}</span>
        <AppSelect v-model="filter.categoryId">
          <option :value="null">
            {{ t('reports.filters.allCategories') }}
          </option>
          <option
            v-for="option in categoryOptions"
            :key="option.id"
            :value="option.id"
          >
            {{ option.label }}
          </option>
        </AppSelect>
      </label>
    </div>

    <ErrorAlert v-if="loadError">
      {{ loadError }}
    </ErrorAlert>
    <ErrorAlert v-else-if="rangeError">
      {{ rangeError }}
    </ErrorAlert>
    <p
      v-if="data.data.value === undefined"
      class="text-ink-subtle"
    >
      {{ t('reports.loading') }}
    </p>

    <template v-else-if="data.data.value">
      <StockOverview :overview="overview" />
      <MovementsChart
        v-if="!rangeError"
        :periods="periods"
        :bucket="filter.bucket"
        :range="range"
      />
      <div
        class="
          grid gap-4
          lg:grid-cols-2
        "
      >
        <ProductReport
          :title="t('reports.low.title')"
          :value-label="t('reports.low.value')"
          :rows="low"
        />
        <ProductReport
          :title="t('reports.top.title')"
          :hint="t('reports.top.hint')"
          :value-label="t('reports.top.value')"
          :rows="movers"
        />
        <ProductReport
          :title="t('reports.slow.title', { days: slowDaysNumber })"
          :value-label="t('reports.slow.value')"
          :rows="slow"
        >
          <template #controls>
            <label class="flex items-center gap-2 text-sm text-ink-muted">
              {{ t('reports.slow.days') }}
              <AppInput
                v-model="filter.slowDays"
                inputmode="numeric"
                class="w-20"
              />
            </label>
          </template>
        </ProductReport>
        <ProductReport
          :title="t('reports.quality.negative')"
          :hint="t('reports.quality.negativeHint')"
          :value-label="t('reports.low.value')"
          :rows="quality.negative"
        />
        <ProductReport
          :title="t('reports.quality.noBarcode')"
          :value-label="t('reports.quality.sku')"
          :rows="quality.noBarcode"
        />
        <ProductReport
          :title="t('reports.quality.noPrice')"
          :value-label="t('reports.quality.sku')"
          :rows="quality.noPrice"
        />
      </div>
    </template>
  </section>
</template>
