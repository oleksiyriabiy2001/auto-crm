<script setup lang="ts">
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Printer } from '@lucide/vue'
import type { Id } from '@auto-crm/core'
import { dailySales, dayInZone, productsInCategory } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import DailyConsumedTable from './components/DailyConsumedTable.vue'
import DailyReturnsTable from './components/DailyReturnsTable.vue'
import DailySalesTable from './components/DailySalesTable.vue'
import SummaryStrip from './components/SummaryStrip.vue'
import { DAILY_CSV_TEXT_COLUMNS, dailyCsvRows } from './daily-csv'
import { addDays } from './days'
import { reportMoney } from './report-money'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import AppSelect from '@/shared/components/AppSelect.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { downloadCsv, toCsv } from '@/shared/utils/csv'
import { formatDateTime, formatDay, SHOP_TIME_ZONE } from '@/shared/utils/format'
import { serviceErrorMessage } from '@/shared/utils/labels'
import { reportService } from '@/shared/services/report.service'
import { settingsService } from '@/shared/services/settings.service'
import { useSessionStore } from '@/shared/stores/session.store'

// SPEC "Analytics", daily sales (admins; the route checks the role): what the
// shop sold on one day, at the prices it sold at, computed on this device.
// Printing (or saving as PDF) drops the app around it and adds a header with
// the shop, the category and when it was printed.
const { t } = useI18n()
const session = useSessionStore()
const data = useLiveQuery(() => reportService.load())
const settings = useLiveQuery(() => settingsService.get())

const today = dayInZone(new Date().toISOString(), SHOP_TIME_ZONE)
const filter = reactive<{ day: string, categoryId: Id | null }>({ day: today, categoryId: null })

// A cleared date field gives ''; the report waits for a day.
const hasDay = computed(() => filter.day !== '')
const step = (days: number) => {
  filter.day = addDays(hasDay.value ? filter.day : today, days)
}

const categoryOptions = computed(() => (data.data.value?.categories ?? []).map((category) => ({ id: category.id, label: category.path.join(' / ') })))
const report = computed(() => {
  const loaded = data.data.value
  if (!loaded || !hasDay.value) return null
  const products = productsInCategory([...loaded.products, ...loaded.deletedProducts], loaded.categories, filter.categoryId)
  // A discount is off a whole receipt and a refund's amount covers all its
  // goods, so neither can be split by category: by category, returns count
  // at their prices instead.
  const allCategories = filter.categoryId === null
  return dailySales(products, loaded.movements, filter.day, SHOP_TIME_ZONE, allCategories ? loaded.discounts : [], allCategories ? loaded.refunds : null)
})
const discountsLeftOut = computed(() => filter.categoryId !== null
  && (data.data.value?.discounts ?? []).some((discount) => dayInZone(discount.occurredAt, SHOP_TIME_ZONE) === filter.day))
const refundsAtPrices = computed(() => filter.categoryId !== null
  && (data.data.value?.refunds ?? []).some((refund) => dayInZone(refund.occurredAt, SHOP_TIME_ZONE) === filter.day))

const cells = computed(() => {
  const totals = report.value?.totals
  if (!totals) return []
  return [
    { label: t('reports.daily.summary.revenue'), value: reportMoney(totals.revenueMinor) },
    ...(totals.discountMinor > 0 ? [{ label: t('reports.daily.summary.discounts'), value: reportMoney(totals.discountMinor) }] : []),
    ...(totals.refundMinor > 0 ? [{ label: t('reports.daily.summary.refunds'), value: reportMoney(totals.refundMinor) }] : []),
    { label: t('reports.daily.summary.cost'), value: reportMoney(totals.costMinor) },
    { label: t('reports.daily.summary.margin'), value: reportMoney(totals.marginMinor) },
    { label: t('reports.daily.summary.consumed'), value: reportMoney(totals.consumedCostMinor) },
  ]
})

// What the totals leave out, said rather than hidden.
const gaps = computed(() => {
  const totals = report.value?.totals
  if (!totals) return []
  return [
    ...(totals.unpricedLines > 0 ? [t('reports.daily.unpriced', { count: totals.unpricedLines })] : []),
    ...(totals.uncostedLines > 0 ? [t('reports.daily.uncosted', { count: totals.uncostedLines })] : []),
    ...(discountsLeftOut.value ? [t('reports.daily.discountsNotByCategory')] : []),
    ...(refundsAtPrices.value ? [t('reports.daily.refundsAtPricesByCategory')] : []),
  ]
})

const dayTitle = computed(() => (hasDay.value ? formatDay(filter.day) : ''))

// Changing the day or category swaps the tables in place; this tells a screen
// reader what it now shows.
const status = computed(() => {
  if (!report.value) return ''
  return t('reports.daily.status', { day: dayTitle.value, count: report.value.sales.length, revenue: reportMoney(report.value.totals.revenueMinor) })
})
const noSalesText = computed(() => (filter.categoryId === null
  ? t('reports.daily.noSales')
  : t('reports.daily.noSalesInCategory', { category: categoryName.value })))

const shopName = computed(() => settings.data.value?.displayName ?? session.shop?.tenant.name ?? '')
// The shop's details under its name on paper (SET-1), the ones that are set.
const shopDetails = computed(() => {
  const row = settings.data.value
  if (!row) return ''
  // ЄДРПОУ has 8 digits, ІПН 10.
  let taxId: string | null = null
  if (row.taxId !== null) {
    taxId = row.taxId.length === 8 ? t('reports.daily.edrpou', { code: row.taxId }) : t('reports.daily.ipn', { code: row.taxId })
  }
  return [row.legalName, taxId, row.address, row.phone].filter((part) => part !== null).join(' · ')
})
const categoryName = computed(() => categoryOptions.value.find((option) => option.id === filter.categoryId)?.label ?? t('reports.filters.allCategories'))
// Set as printing starts, from the button or the browser's own Print.
const printedAt = ref(formatDateTime(new Date().toISOString()))
const stampPrintTime = () => {
  printedAt.value = formatDateTime(new Date().toISOString())
}
onMounted(() => {
  window.addEventListener('beforeprint', stampPrintTime)
})
onBeforeUnmount(() => {
  window.removeEventListener('beforeprint', stampPrintTime)
})
const print = () => {
  window.print()
}

const hasLines = computed(() => report.value !== null && (report.value.sales.length > 0 || report.value.consumed.length > 0))
const downloadDay = () => {
  if (!report.value) return
  downloadCsv(toCsv(dailyCsvRows(report.value, filter.day), DAILY_CSV_TEXT_COLUMNS), `auto-crm-daily-${filter.day}.csv`)
}
const loadError = computed(() => (data.error.value ? serviceErrorMessage(data.error.value) : null))
</script>

<template>
  <section class="space-y-4">
    <AppButton
      variant="link"
      class="
        text-sm
        print:hidden
      "
      :to="{ name: 'reports' }"
    >
      <ArrowLeft :size="16" />
      {{ t('reports.daily.back') }}
    </AppButton>

    <div
      class="
        hidden
        print:block
      "
    >
      <p class="font-bold">
        {{ shopName }}
      </p>
      <p
        v-if="shopDetails"
        class="text-sm"
      >
        {{ shopDetails }}
      </p>
    </div>
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-bold tracking-tight">
        {{ t('reports.daily.title') }}
        <span
          v-if="dayTitle"
          class="font-normal text-ink-muted"
        >{{ dayTitle }}</span>
      </h1>
      <div
        class="
          flex flex-wrap gap-2
          print:hidden
        "
      >
        <AppButton
          variant="secondary"
          :disabled="!hasLines"
          @click="downloadDay"
        >
          <Download />
          {{ t('reports.daily.download') }}
        </AppButton>
        <AppButton
          variant="secondary"
          :disabled="!report"
          @click="print"
        >
          <Printer />
          {{ t('reports.daily.print') }}
        </AppButton>
      </div>
    </div>
    <p
      class="
        hidden text-sm text-ink-muted
        print:block
      "
    >
      {{ t('reports.daily.printedLine', { category: categoryName, at: printedAt }) }}
    </p>

    <div
      class="
        flex flex-wrap items-end gap-3
        print:hidden
      "
    >
      <div>
        <label
          for="daily-day"
          class="mb-1 block text-sm font-medium"
        >{{ t('reports.daily.day') }}</label>
        <div class="flex items-center gap-1">
          <AppButton
            variant="secondary"
            size="icon"
            :aria-label="t('reports.daily.previous')"
            @click="step(-1)"
          >
            <ChevronLeft />
          </AppButton>
          <AppInput
            id="daily-day"
            v-model="filter.day"
            type="date"
            :max="today"
          />
          <AppButton
            variant="secondary"
            size="icon"
            :aria-label="t('reports.daily.next')"
            :disabled="hasDay && filter.day >= today"
            @click="step(1)"
          >
            <ChevronRight />
          </AppButton>
        </div>
      </div>
      <AppButton
        v-if="filter.day !== today"
        variant="link"
        class="mb-2.5"
        @click="filter.day = today"
      >
        {{ t('reports.daily.today') }}
      </AppButton>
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
    <p
      v-else-if="data.data.value === undefined"
      class="text-ink-subtle"
    >
      {{ t('reports.loading') }}
    </p>
    <p
      v-else-if="!report"
      class="text-ink-subtle"
    >
      {{ t('reports.daily.pickDay') }}
    </p>

    <p
      class="sr-only"
      aria-live="polite"
    >
      {{ status }}
    </p>
    <template v-if="report">
      <SummaryStrip :cells="cells" />
      <ul
        v-if="gaps.length"
        class="space-y-0.5 text-sm text-warning"
      >
        <li
          v-for="gap in gaps"
          :key="gap"
        >
          {{ gap }}
        </li>
      </ul>

      <section
        aria-labelledby="daily-sales-heading"
        class="space-y-2"
      >
        <h2
          id="daily-sales-heading"
          class="font-semibold"
        >
          {{ t('reports.daily.sales') }} <span class="font-normal text-ink-subtle">{{ t('reports.count', { count: report.sales.length }) }}</span>
        </h2>
        <DailySalesTable
          v-if="report.sales.length"
          :lines="report.sales"
          :totals="report.totals"
        />
        <p
          v-else
          class="
            rounded-xl bg-surface px-4 py-8 text-center text-sm text-ink-subtle ring-1 ring-line
          "
        >
          {{ noSalesText }}
        </p>
      </section>

      <DailyConsumedTable
        v-if="report.consumed.length"
        :lines="report.consumed"
        :total-cost-minor="report.totals.consumedCostMinor"
      />
      <DailyReturnsTable
        v-if="report.returned.length"
        :lines="report.returned"
      />
    </template>
  </section>
</template>
