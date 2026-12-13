<script setup lang="ts">
import type { Id, Overlaid, PaymentMethod, Payments, Receipt, Refund, Shift, ShiftReceipt, ShiftRefund, ShiftReport } from '@auto-crm/core'
import { paymentMethodsUsed, PaymentMethodSchema } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { reportMoney } from '../report-money'
import SummaryStrip from './SummaryStrip.vue'
import PendingBadge from '@/shared/components/PendingBadge.vue'
import { formatQuantity, formatTime } from '@/shared/utils/format'
import { paymentMethodLabel } from '@/shared/utils/labels'

// One register's shift: revenue, receipts, how customers paid, who sold what,
// and the cash expected against the cash counted. A shift nobody closed ended
// at midnight: its cash is the app's calculation, with nothing to compare.
const { shift, registerName, report, productName, sellerName, history, refunds } = defineProps<{
  shift: Overlaid<Shift>
  registerName: string
  report: ShiftReport
  productName: (id: Id) => string
  sellerName: (id: Id) => string
  // The day's receipts, oldest first (shiftReceipts).
  history: readonly ShiftReceipt<Overlaid<Receipt>>[]
  // The day's refunds, oldest first (shiftRefunds).
  refunds: readonly ShiftRefund<Overlaid<Refund>>[]
}>()

const { t } = useI18n()
const headingId = useId()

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
const amountOf = (payments: Payments, method: PaymentMethod): number => {
  switch (method) {
    case 'cash':
      return payments.cashMinor
    case 'card':
      return payments.cardMinor
    case 'transfer':
      return payments.transferMinor
  }
}
// One method's name, or "Частинами: готівка …, картка …" when paid in parts.
const paymentText = (payments: Payments): string => {
  const used = paymentMethodsUsed(payments)
  const [only] = used
  if (used.length === 0) return '—'
  if (used.length === 1 && only) return paymentMethodLabel(only)
  const parts = used.map((method) => `${paymentMethodLabel(method).toLocaleLowerCase('uk')} ${reportMoney(amountOf(payments, method))}`)
  return t('reports.shifts.paidInParts', { parts: parts.join(', ') })
}
const lateTimes = computed(() => history.filter((row) => row.late).map((row) => formatTime(row.receipt.occurredAt)))
// What was sold and when: one row per receipt.
const itemsText = (lines: readonly { productId: Id, quantity: number }[]): string =>
  lines.map((line) => t('reports.shifts.item', { name: productName(line.productId), quantity: formatQuantity(line.quantity) })).join(', ')
// Receipts and refunds together, by time: a refund's money negative.
const receipts = computed(() => [
  ...history.map((row) => ({
    id: row.receipt.id,
    at: new Date(row.receipt.occurredAt).getTime(),
    time: formatTime(row.receipt.occurredAt),
    refund: false,
    seller: sellerName(row.receipt.createdBy),
    items: itemsText(row.lines),
    payment: paymentText(row.receipt.payments),
    discount: row.receipt.discountMinor > 0 ? reportMoney(row.receipt.discountMinor) : '—',
    total: reportMoney(row.totalMinor),
    late: row.late,
    pending: row.receipt.pending,
  })),
  ...refunds.map((row) => ({
    id: row.refund.id,
    at: new Date(row.refund.occurredAt).getTime(),
    time: formatTime(row.refund.occurredAt),
    refund: true,
    seller: sellerName(row.refund.createdBy),
    items: itemsText(row.lines),
    payment: paymentText(row.refund.payments),
    discount: '—',
    total: reportMoney(-row.totalMinor),
    late: row.late,
    pending: row.refund.pending,
  })),
].sort((a, b) => a.at - b.at))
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
      <template v-if="report.refundMinor > 0">
        {{ t('reports.shifts.refunds', { amount: reportMoney(report.refundMinor) }) }}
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

    <details
      v-if="receipts.length > 0"
      class="text-sm"
    >
      <summary class="cursor-pointer font-semibold">
        {{ refunds.length > 0 ? t('reports.shifts.historyWithRefunds', { count: receipts.length }) : t('reports.shifts.history', { count: receipts.length }) }}
      </summary>
      <div class="mt-2 overflow-x-auto">
        <table class="w-full">
          <thead class="text-left text-ink-muted">
            <tr>
              <th class="py-1 pr-4 font-medium">
                {{ t('reports.shifts.columns.time') }}
              </th>
              <th class="py-1 pr-4 font-medium">
                {{ t('reports.shifts.columns.seller') }}
              </th>
              <th class="py-1 pr-4 font-medium">
                {{ t('reports.shifts.columns.items') }}
              </th>
              <th class="py-1 pr-4 font-medium">
                {{ t('reports.shifts.columns.payment') }}
              </th>
              <th class="py-1 pr-4 text-right font-medium">
                {{ t('reports.shifts.columns.discount') }}
              </th>
              <th class="py-1 text-right font-medium">
                {{ t('reports.shifts.columns.total') }}
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-line-soft">
            <tr
              v-for="row in receipts"
              :key="row.id"
            >
              <td class="py-1.5 pr-4 align-top whitespace-nowrap">
                {{ row.time }}
                <span
                  v-if="row.refund"
                  class="block text-xs font-medium text-ink"
                >{{ t('reports.shifts.refundRow') }}</span>
                <span
                  v-if="row.late"
                  class="block text-xs text-warning"
                >{{ t('reports.shifts.afterClose') }}</span>
                <PendingBadge
                  v-if="row.pending"
                  class="mt-1 inline-block"
                />
              </td>
              <td class="py-1.5 pr-4 align-top">
                {{ row.seller }}
              </td>
              <td class="py-1.5 pr-4 align-top wrap-anywhere">
                {{ row.items }}
              </td>
              <td class="py-1.5 pr-4 align-top whitespace-nowrap">
                {{ row.payment }}
              </td>
              <td class="py-1.5 pr-4 text-right align-top whitespace-nowrap">
                {{ row.discount }}
              </td>
              <td class="py-1.5 text-right align-top whitespace-nowrap">
                {{ row.total }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </section>
</template>
