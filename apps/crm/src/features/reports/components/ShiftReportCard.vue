<script setup lang="ts">
import type { CashEntry, Correction, Id, Overlaid, Receipt, Refund, Shift, ShiftCorrections, ShiftReceipt, ShiftRefund, ShiftReport } from '@auto-crm/core'
import { PaymentMethodSchema } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { reportMoney } from '../report-money'
import CashCorrectionForm from './CashCorrectionForm.vue'
import ShiftHistory from './ShiftHistory.vue'
import SummaryStrip from './SummaryStrip.vue'
import PendingBadge from '@/shared/components/PendingBadge.vue'
import { useCan } from '@/shared/composables/useCan'
import { formatDateTime, formatQuantity, formatTime } from '@/shared/utils/format'
import { paymentMethodLabel } from '@/shared/utils/labels'

// One register's shift: revenue, receipts, how customers paid, who sold what,
// and the cash expected against the cash counted. A shift nobody closed ended
// at midnight: its cash is the app's calculation, with nothing to compare.
// Admins correct its cash and receipts afterwards (SHF-6); a corrected figure
// says what it was.
const { shift, registerName, report, productName, sellerName, history, refunds, cashEntries, corrections } = defineProps<{
  shift: Overlaid<Shift>
  registerName: string
  report: ShiftReport
  productName: (id: Id) => string
  sellerName: (id: Id) => string
  // The day's receipts, oldest first (shiftReceipts).
  history: readonly ShiftReceipt<Overlaid<Receipt>>[]
  // The day's refunds, oldest first (shiftRefunds).
  refunds: readonly ShiftRefund<Overlaid<Refund>>[]
  // The shift's cash entries, oldest first (shiftCashEntries).
  cashEntries: readonly Overlaid<CashEntry>[]
  corrections: ShiftCorrections
}>()

const { t } = useI18n()
const can = useCan()
const headingId = useId()

const correctionValues = (correction: Correction<number>) =>
  ({ was: reportMoney(correction.was), by: correction.by ?? t('reports.shifts.unknownSeller'), at: formatDateTime(correction.at) })
// What an admin corrected, and what it was before.
const correctedNotes = computed(() => {
  const opening = corrections.openingCash.get(shift.id)
  const counted = corrections.countedCash.get(shift.id)
  return [
    ...(opening ? [t('reports.shifts.correctedOpening', correctionValues(opening))] : []),
    ...(counted ? [t('reports.shifts.correctedCounted', correctionValues(counted))] : []),
  ]
})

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
  // Nobody counted a shift closed at midnight: the app's figure stands in.
  report.state === 'closedAtMidnight'
    ? { label: t('reports.shifts.calculatedCash'), value: reportMoney(report.expectedCashMinor) }
    : { label: t('reports.shifts.countedCash'), value: reportMoney(report.countedCashMinor) },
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
  refund: row.refundMinor > 0 ? t('reports.shifts.sellerRefund', { amount: reportMoney(row.refundMinor) }) : null,
})))
const products = computed(() => report.products.map((row) => ({ ...row, name: productName(row.productId), amount: reportMoney(row.revenueMinor), quantityText: formatQuantity(row.quantity) })))
// The cash beside the figures, one sentence each: what the drawer started
// with, then only what happened (discounts, refunds, cash in and out).
const cashFacts = computed(() => [
  t('reports.shifts.openingCash', { amount: reportMoney(shift.openingCashMinor) }),
  ...(report.discountMinor > 0 ? [t('reports.shifts.discounts', { amount: reportMoney(report.discountMinor) })] : []),
  ...(report.refundMinor > 0 ? [t('reports.shifts.refunds', { amount: reportMoney(report.refundMinor) })] : []),
  ...(report.cashInMinor > 0 ? [t('reports.shifts.cashIn', { amount: reportMoney(report.cashInMinor) })] : []),
  ...(report.cashOutMinor > 0 ? [t('reports.shifts.cashOut', { amount: reportMoney(report.cashOutMinor) })] : []),
].join(' '))

// A cancelled receipt counts nowhere, so its time is not late either.
const lateTimes = computed(() => history.filter((row) => row.late && !row.cancelled).map((row) => formatTime(row.receipt.occurredAt)))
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

    <SummaryStrip
      :cells="cells"
      inset
    />
    <p class="text-sm text-pretty text-ink-muted">
      {{ cashFacts }}
      <span
        v-if="difference"
        class="ml-2 font-semibold"
        :class="difference.tone"
      >{{ difference.text }}</span>
    </p>
    <p
      v-for="note in correctedNotes"
      :key="note"
      class="text-sm text-warning"
    >
      {{ note }}
    </p>
    <CashCorrectionForm
      v-if="can('correctShifts')"
      :shift="shift"
    />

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
              <span class="block text-xs text-ink-muted">
                {{ t('reports.shifts.receiptCount', { count: row.receiptCount }) }}
              </span>
              <span
                v-if="row.discount"
                class="block text-xs text-ink-muted"
              >{{ row.discount }}</span>
              <span
                v-if="row.refund"
                class="block text-xs text-ink-muted"
              >{{ row.refund }}</span>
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

    <ShiftHistory
      :history="history"
      :refunds="refunds"
      :cash-entries="cashEntries"
      :corrections="corrections"
      :product-name="productName"
      :seller-name="sellerName"
      :can-correct="can('correctShifts')"
    />
  </section>
</template>
