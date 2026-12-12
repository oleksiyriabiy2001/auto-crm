<script setup lang="ts">
import type { Id, Overlaid, Shift, ShiftReport } from '@auto-crm/core'
import { PaymentMethodSchema } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { reportMoney } from '../report-money'
import SummaryStrip from './SummaryStrip.vue'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import FormField from '@/shared/components/FormField.vue'
import PendingBadge from '@/shared/components/PendingBadge.vue'
import { formatQuantity, formatTime } from '@/shared/utils/format'
import { paymentMethodLabel } from '@/shared/utils/labels'
import { MoneyTextSchema } from '@/shared/utils/number-text'

// One register's shift: revenue, receipts, how customers paid, who sold what,
// and the cash expected against the cash counted. A shift that ended at
// midnight uncounted can be counted here.
const { shift, registerName, report, productName, sellerName, lateTimes } = defineProps<{
  shift: Overlaid<Shift>
  registerName: string
  report: ShiftReport
  productName: (id: Id) => string
  sellerName: (id: Id) => string
  lateTimes: readonly string[]
}>()
const emit = defineEmits<{ count: [closingCashMinor: number] }>()

const { t } = useI18n()
const headingId = useId()
const counted = ref('')
const countInvalid = ref(false)

const status = computed(() => {
  switch (report.state) {
    case 'open':
      return t('reports.shifts.openSince', { time: formatTime(shift.openedAt) })
    case 'closed':
      return t('reports.shifts.openedClosed', { opened: formatTime(shift.openedAt), closed: shift.closedAt ? formatTime(shift.closedAt) : '' })
    case 'closedAtMidnight':
      return t('reports.shifts.endedAtMidnight', { opened: formatTime(shift.openedAt) })
  }
})

const cells = computed(() => [
  { label: t('reports.shifts.revenue'), value: reportMoney(report.revenueMinor) },
  { label: t('reports.shifts.receipts'), value: String(report.receiptCount) },
  { label: t('reports.shifts.expectedCash'), value: reportMoney(report.expectedCashMinor) },
  { label: t('reports.shifts.countedCash'), value: reportMoney(report.countedCashMinor) },
])

// Negative is a shortage.
const difference = computed(() => {
  const value = report.differenceMinor
  if (value === null) return null
  if (value === 0) return { text: t('reports.shifts.balanced'), tone: 'text-success' }
  return value < 0
    ? { text: t('reports.shifts.short', { amount: reportMoney(-value) }), tone: 'text-danger' }
    : { text: t('reports.shifts.over', { amount: reportMoney(value) }), tone: 'text-warning' }
})

const payments = computed(() => PaymentMethodSchema.options.map((method) => ({ method, label: paymentMethodLabel(method), amount: reportMoney(report.byPaymentMethod[method]) })))
const sellers = computed(() => report.bySeller.map((row) => ({
  ...row,
  name: sellerName(row.sellerId),
  amount: reportMoney(row.revenueMinor),
  discount: row.discountMinor > 0 ? t('reports.shifts.sellerDiscount', { amount: reportMoney(row.discountMinor) }) : null,
})))
const products = computed(() => report.products.map((row) => ({ ...row, name: productName(row.productId), amount: reportMoney(row.revenueMinor), quantityText: formatQuantity(row.quantity) })))
const canCount = computed(() => report.state === 'closedAtMidnight')

const submitCount = () => {
  const parsed = MoneyTextSchema.safeParse(counted.value)
  countInvalid.value = !parsed.success || parsed.data === null
  if (parsed.success && parsed.data !== null) emit('count', parsed.data)
}
</script>

<template>
  <section
    class="space-y-3 rounded-xl bg-surface p-4 ring-1 ring-line"
    :aria-labelledby="headingId"
  >
    <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2
        :id="headingId"
        class="text-lg font-semibold"
      >
        {{ registerName }}
      </h2>
      <span class="text-sm text-ink-muted">{{ status }}</span>
      <PendingBadge v-if="shift.pending" />
    </div>

    <SummaryStrip :cells="cells" />
    <p class="text-sm text-ink-muted">
      {{ t('reports.shifts.openingCash', { amount: reportMoney(shift.openingCashMinor) }) }}
      <template v-if="report.discountMinor > 0">
        {{ t('reports.shifts.discounts', { amount: reportMoney(report.discountMinor) }) }}
      </template>
      <span
        v-if="difference"
        class="ml-2 font-semibold"
        :class="difference.tone"
      >{{ difference.text }}</span>
    </p>

    <p
      v-if="lateTimes.length > 0"
      class="rounded-lg bg-warning-tint p-3 text-sm"
    >
      {{ t('reports.shifts.late', { count: lateTimes.length, times: lateTimes.join(', ') }) }}
    </p>
    <p
      v-if="report.unpricedLines > 0"
      class="text-sm text-ink-muted"
    >
      {{ t('reports.shifts.unpriced', { count: report.unpricedLines }) }}
    </p>

    <form
      v-if="canCount"
      class="flex flex-wrap items-end gap-3"
      novalidate
      @submit.prevent="submitCount"
    >
      <FormField
        :label="t('reports.shifts.enterCount')"
        :error="countInvalid ? t('shift.cashInvalid') : null"
      >
        <AppInput
          v-model="counted"
          inputmode="decimal"
          class="w-40"
          :invalid="countInvalid"
        />
      </FormField>
      <AppButton
        type="submit"
        variant="secondary"
      >
        {{ t('reports.shifts.saveCount') }}
      </AppButton>
    </form>

    <div
      class="
        grid gap-4
        lg:grid-cols-3
      "
    >
      <table class="w-full text-sm">
        <caption class="pb-1 text-left font-semibold">
          {{ t('reports.shifts.payments') }}
        </caption>
        <tbody class="divide-y divide-line-soft">
          <tr
            v-for="row in payments"
            :key="row.method"
          >
            <td class="py-1.5 pr-4">
              {{ row.label }}
            </td>
            <td class="py-1.5 text-right whitespace-nowrap">
              {{ row.amount }}
            </td>
          </tr>
        </tbody>
      </table>

      <table class="w-full text-sm">
        <caption class="pb-1 text-left font-semibold">
          {{ t('reports.shifts.sellers') }}
        </caption>
        <tbody class="divide-y divide-line-soft">
          <tr
            v-for="row in sellers"
            :key="row.sellerId"
          >
            <td class="py-1.5 pr-4 wrap-anywhere">
              {{ row.name }}
            </td>
            <td class="py-1.5 pr-4 text-right whitespace-nowrap text-ink-muted">
              {{ t('reports.shifts.receiptCount', { count: row.receiptCount }) }}
              <span
                v-if="row.discount"
                class="block"
              >{{ row.discount }}</span>
            </td>
            <td class="py-1.5 text-right whitespace-nowrap">
              {{ row.amount }}
            </td>
          </tr>
          <tr v-if="sellers.length === 0">
            <td class="py-1.5 text-ink-subtle">
              {{ t('reports.shifts.noSales') }}
            </td>
          </tr>
        </tbody>
      </table>

      <table class="w-full text-sm">
        <caption class="pb-1 text-left font-semibold">
          {{ t('reports.shifts.products') }}
          <span
            v-if="report.discountMinor > 0"
            class="block text-xs font-normal text-ink-muted"
          >{{ t('reports.shifts.productsBeforeDiscounts') }}</span>
        </caption>
        <tbody class="divide-y divide-line-soft">
          <tr
            v-for="row in products"
            :key="row.productId"
          >
            <td class="py-1.5 pr-4 wrap-anywhere">
              <RouterLink
                :to="{ name: 'product', params: { id: row.productId } }"
                class="
                  text-ink
                  hover:text-accent hover:underline
                "
              >
                {{ row.name }}
              </RouterLink>
            </td>
            <td class="py-1.5 pr-4 text-right whitespace-nowrap">
              {{ row.quantityText }}
            </td>
            <td class="py-1.5 text-right whitespace-nowrap">
              {{ row.amount }}
            </td>
          </tr>
          <tr v-if="products.length === 0">
            <td class="py-1.5 text-ink-subtle">
              {{ t('reports.shifts.noSales') }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
