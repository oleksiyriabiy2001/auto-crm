<script setup lang="ts">
import type { CashEntry, Id, Overlaid, PaymentMethod, Payments, Receipt, Refund, ShiftCorrections, ShiftReceipt, ShiftRefund } from '@auto-crm/core'
import { paymentMethodsUsed } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import { reportMoney } from '../report-money'
import ReceiptPaymentForm from './ReceiptPaymentForm.vue'
import AppButton from '@/shared/components/AppButton.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import PendingBadge from '@/shared/components/PendingBadge.vue'
import { useConfirm } from '@/shared/composables/useConfirm'
import { useNotice } from '@/shared/composables/useNotice'
import { useReceiptPrint } from '@/shared/composables/useReceiptPrint'
import { formatDateTime, formatQuantity, formatTime } from '@/shared/utils/format'
import { paymentMethodLabel, serviceErrorMessage } from '@/shared/utils/labels'
import { receiptService } from '@/shared/services/receipt.service'

// A register's day, by time: receipts, refunds (money given back, negative)
// and cash put into the drawer or taken out. Admins correct a receipt's
// payment or cancel it here (SHF-6); a corrected or cancelled receipt says so.
const { history, refunds, cashEntries, corrections, productName, sellerName, canCorrect } = defineProps<{
  // Oldest first (shiftReceipts, shiftRefunds, shiftCashEntries).
  history: readonly ShiftReceipt<Overlaid<Receipt>>[]
  refunds: readonly ShiftRefund<Overlaid<Refund>>[]
  cashEntries: readonly Overlaid<CashEntry>[]
  corrections: ShiftCorrections
  productName: (id: Id) => string
  sellerName: (id: Id) => string
  canCorrect: boolean
}>()

const { t } = useI18n()
const confirm = useConfirm()
const notice = useNotice()
const printReceipt = useReceiptPrint()

// The receipt whose payment form is open.
const editing = ref<Id | null>(null)
const error = ref<string | null>(null)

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
const itemsText = (lines: readonly { productId: Id, quantity: number }[]): string =>
  lines.map((line) => t('reports.shifts.item', { name: productName(line.productId), quantity: formatQuantity(line.quantity) })).join(', ')

interface Row {
  id: Id
  at: number
  time: string
  mark: string | null
  seller: string
  items: string
  payment: string
  discount: string
  total: string
  late: boolean
  pending: boolean
  // A standing receipt an admin may correct, and what was due on it.
  receipt: { payments: Payments, dueMinor: number, total: string } | null
  cancelled: { by: string } | null
  paymentWas: string | null
  // A receipt or refund whose slip can be printed again.
  slip: 'receipt' | 'refund' | null
}

const rows = computed<Row[]>(() => [
  ...history.map((row): Row => {
    const corrected = corrections.payments.get(row.receipt.id)
    const { cancelledAt, cancelledBy } = row.receipt
    return {
      id: row.receipt.id,
      at: new Date(row.receipt.occurredAt).getTime(),
      time: formatTime(row.receipt.occurredAt),
      mark: row.cancelled ? t('reports.shifts.cancelledRow') : null,
      seller: sellerName(row.receipt.createdBy),
      items: itemsText(row.lines),
      payment: paymentText(row.receipt.payments),
      discount: row.receipt.discountMinor > 0 ? reportMoney(row.receipt.discountMinor) : '—',
      total: reportMoney(row.totalMinor),
      late: row.late,
      pending: row.receipt.pending,
      receipt: row.cancelled ? null : { payments: row.receipt.payments, dueMinor: row.totalMinor, total: reportMoney(row.totalMinor) },
      cancelled: cancelledAt !== null && cancelledBy !== null
        ? { by: t('reports.shifts.cancelledBy', { by: sellerName(cancelledBy), at: formatDateTime(cancelledAt) }) }
        : null,
      paymentWas: corrected
        ? `${t('reports.shifts.correctedPayment', { was: paymentText(corrected.was) })} · ${corrected.by ?? t('reports.shifts.unknownSeller')}, ${formatDateTime(corrected.at)}`
        : null,
      slip: row.cancelled ? null : 'receipt',
    }
  }),
  ...refunds.map((row): Row => ({
    id: row.refund.id,
    at: new Date(row.refund.occurredAt).getTime(),
    time: formatTime(row.refund.occurredAt),
    mark: t('reports.shifts.refundRow'),
    seller: sellerName(row.refund.createdBy),
    items: itemsText(row.lines),
    payment: paymentText(row.refund.payments),
    discount: '—',
    total: reportMoney(-row.totalMinor),
    late: row.late,
    pending: row.refund.pending,
    receipt: null,
    cancelled: null,
    paymentWas: null,
    slip: 'refund',
  })),
  ...cashEntries.map((entry): Row => ({
    id: entry.id,
    at: new Date(entry.occurredAt).getTime(),
    time: formatTime(entry.occurredAt),
    mark: entry.kind === 'in' ? t('reports.shifts.cashInRow') : t('reports.shifts.cashOutRow'),
    seller: sellerName(entry.createdBy),
    items: entry.note,
    payment: paymentMethodLabel('cash'),
    discount: '—',
    total: reportMoney(entry.kind === 'in' ? entry.amountMinor : -entry.amountMinor),
    late: false,
    pending: entry.pending,
    receipt: null,
    cancelled: null,
    paymentWas: null,
    slip: null,
  })),
].sort((a, b) => a.at - b.at))

const title = computed(() => {
  const count = rows.value.length
  if (cashEntries.length > 0) return t('reports.shifts.historyAll', { count })
  return refunds.length > 0 ? t('reports.shifts.historyWithRefunds', { count }) : t('reports.shifts.history', { count })
})

const cancel = async (id: Id, total: string) => {
  error.value = null
  if (!await confirm({
    message: t('reports.shifts.receiptActions.confirmCancel', { total }),
    confirmLabel: t('reports.shifts.receiptActions.cancel'),
    cancelLabel: t('reports.shifts.receiptActions.keep'),
    destructive: true,
  })) return
  try {
    await receiptService.cancel(id)
    notice.notify('success', t('reports.shifts.receiptActions.cancelled'))
  } catch (e) {
    error.value = serviceErrorMessage(e)
  }
}
</script>

<template>
  <details
    v-if="rows.length > 0"
    class="text-sm"
  >
    <summary class="cursor-pointer font-semibold">
      {{ title }}
    </summary>
    <ErrorAlert
      v-if="error"
      class="mt-2"
    >
      {{ error }}
    </ErrorAlert>
    <div class="mt-2 overflow-x-auto">
      <div class="min-w-3xl">
        <table class="w-full">
          <thead class="text-left text-ink-muted">
            <tr>
              <th class="py-1 pr-4 font-medium">
                {{ t('reports.shifts.columns.time') }}
              </th>
              <th class="py-1 pr-4 font-medium">
                {{ t('reports.shifts.columns.seller') }}
              </th>
              <th class="min-w-48 py-1 pr-4 font-medium">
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
            <template
              v-for="row in rows"
              :key="row.id"
            >
              <tr :class="{ 'text-ink-subtle': row.cancelled }">
                <td class="py-1.5 pr-4 align-top whitespace-nowrap">
                  {{ row.time }}
                  <span
                    v-if="row.mark"
                    class="block text-xs font-medium"
                    :class="row.cancelled ? 'text-danger' : 'text-ink'"
                  >{{ row.mark }}</span>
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
                  <span
                    v-if="row.cancelled"
                    class="block text-xs"
                  >{{ row.cancelled.by }}</span>
                </td>
                <td class="py-1.5 pr-4 align-top">
                  <span class="whitespace-nowrap">{{ row.payment }}</span>
                  <span
                    v-if="row.paymentWas"
                    class="block text-xs text-ink-muted"
                  >{{ row.paymentWas }}</span>
                  <span
                    v-if="(row.slip || (canCorrect && row.receipt)) && editing !== row.id"
                    class="
                      mt-1 flex flex-wrap gap-x-3
                      print:hidden
                    "
                  >
                    <AppButton
                      v-if="row.slip"
                      variant="link"
                      class="py-1 text-xs"
                      @click="printReceipt(row.slip, row.id)"
                    >
                      {{ t('reports.shifts.receiptActions.print') }}
                    </AppButton>
                    <AppButton
                      v-if="canCorrect && row.receipt"
                      variant="link"
                      class="py-1 text-xs"
                      @click="editing = row.id"
                    >
                      {{ t('reports.shifts.receiptActions.changePayment') }}
                    </AppButton>
                    <AppButton
                      v-if="canCorrect && row.receipt"
                      variant="dangerLink"
                      class="py-1 text-xs"
                      @click="cancel(row.id, row.receipt.total)"
                    >
                      {{ t('reports.shifts.receiptActions.cancel') }}
                    </AppButton>
                  </span>
                </td>
                <td class="py-1.5 pr-4 text-right align-top whitespace-nowrap">
                  {{ row.discount }}
                </td>
                <td
                  class="py-1.5 text-right align-top whitespace-nowrap"
                  :class="{ 'line-through': row.cancelled }"
                >
                  {{ row.total }}
                </td>
              </tr>
              <tr v-if="row.receipt && editing === row.id">
                <td
                  colspan="6"
                  class="pb-2"
                >
                  <ReceiptPaymentForm
                    :receipt-id="row.id"
                    :due-minor="row.receipt.dueMinor"
                    :payments="row.receipt.payments"
                    @close="editing = null"
                  />
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </div>
  </details>
</template>
