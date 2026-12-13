<script setup lang="ts">
import type { Id, PaymentMethod } from '@auto-crm/core'
import { PaymentMethodSchema, receiptSubtotal } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import type { ListMode, ScanLine } from '../scan-list'
import { toMovements } from '../scan-list'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import NoOpenShift from '@/shared/components/NoOpenShift.vue'
import ReceiptDiscount from '@/shared/components/ReceiptDiscount.vue'
import RefundAmount from '@/shared/components/RefundAmount.vue'
import SplitPayment from '@/shared/components/SplitPayment.vue'
import SegmentedControl from '@/shared/components/SegmentedControl.vue'
import { useReceiptPrint } from '@/shared/composables/useReceiptPrint'
import { useSaleContext } from '@/shared/composables/useSaleContext'
import { formatQuantity } from '@/shared/utils/format'
import { paymentMethodLabel, serviceErrorMessage, unitLabel } from '@/shared/utils/labels'
import { MoneyTextSchema } from '@/shared/utils/number-text'
import type { ProductView } from '@/shared/services/product.service'
import { receiptService } from '@/shared/services/receipt.service'
import { refundService } from '@/shared/services/refund.service'
import { stockService } from '@/shared/services/stock.service'
import { useRegisterStore } from '@/shared/stores/register.store'

// A receive, sale or consume list: quantities can be corrected before the
// whole list is recorded as movements, all or nothing. With shifts on, a sale
// list is one customer's receipt, with how they paid, in the open shift.
const { mode, lines, products } = defineProps<{
  mode: ListMode
  lines: readonly ScanLine[]
  products: ReadonlyMap<Id, ProductView>
}>()
const emit = defineEmits<{
  setQuantity: [productId: Id, quantity: string]
  remove: [productId: Id]
  recorded: [count: number]
}>()

const { t } = useI18n()
const listEl = useTemplateRef<HTMLElement>('list-element')
const error = ref<string | null>(null)
const showInvalid = ref(false)
const busy = ref(false)
const saleContext = useSaleContext()
const register = useRegisterStore()
const printReceipt = useReceiptPrint()
// One way, or in parts: the card part typed, the rest in cash.
const paymentChoice = ref<PaymentMethod | 'split'>('cash')
const cardPart = ref('')
const cardInvalid = ref(false)
// A discount off the whole receipt, as typed.
const discount = ref('')
const discountInvalid = ref(false)
// A return's refund: paid out one way; the amount as typed, empty for the
// goods at their prices.
const refundMethod = ref<PaymentMethod>('cash')
const refundAmount = ref('')
const refundInvalid = ref(false)

// With shifts on, the open shift a sale goes into; null when it is off or
// the device's register has no open shift.
const asReceipt = computed(() => mode === 'sale' && Boolean(saleContext.value))
const asRefund = computed(() => mode === 'return' && Boolean(saleContext.value))
const openShiftId = computed(() => (saleContext.value?.state === 'open' ? saleContext.value.shift?.id ?? null : null))
const blocked = computed(() => (asReceipt.value || asRefund.value) && openShiftId.value === null)
const refundOptions = computed(() => PaymentMethodSchema.options.map((method) => ({ value: method, label: paymentMethodLabel(method) })))
const paymentOptions = computed(() => [
  ...PaymentMethodSchema.options.map((method) => ({ value: method, label: paymentMethodLabel(method) })),
  { value: 'split' as const, label: t('receipt.split') },
])
// The list at the products' current prices, which the receipt will copy.
const subtotal = computed(() => receiptSubtotal(toMovements(lines, mode).movements.map((movement) => ({
  quantityDelta: -movement.quantity,
  unitPriceMinor: products.get(movement.productId)?.salePriceMinor ?? null,
}))))

// What the customer pays: the list less the discount typed so far.
const due = computed(() => {
  const parsed = MoneyTextSchema.safeParse(discount.value)
  return Math.max(subtotal.value - (parsed.success ? parsed.data ?? 0 : 0), 0)
})

const invalid = computed(() => new Set(toMovements(lines, mode).invalid))
const rows = computed(() => lines.map((line) => {
  const product = products.get(line.productId) ?? null
  return {
    line,
    name: product?.name ?? t('scan.unknownProductLine'),
    stock: product ? t('scan.inStock', { quantity: `${formatQuantity(product.quantity)} ${unitLabel(product.unit)}` }) : null,
    invalid: showInvalid.value && invalid.value.has(line.productId),
  }
}))

const confirmLabel = computed(() => {
  switch (mode) {
    case 'receive':
      return t('scan.confirm.receive', { count: lines.length })
    case 'sale':
      return t('scan.confirm.sale', { count: lines.length })
    case 'consume':
      return t('scan.confirm.consume', { count: lines.length })
    case 'return':
      return t('scan.confirm.return', { count: lines.length })
  }
})

const record = async () => {
  error.value = null
  const { movements } = toMovements(lines, mode)
  if (invalid.value.size > 0) {
    showInvalid.value = true
    error.value = t('scan.fixQuantities')
    await nextTick()
    listEl.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }
  const discountMinor = MoneyTextSchema.safeParse(discount.value)
  discountInvalid.value = asReceipt.value && !discountMinor.success
  const cardMinor = MoneyTextSchema.safeParse(cardPart.value)
  cardInvalid.value = asReceipt.value && paymentChoice.value === 'split' && (!cardMinor.success || cardMinor.data === null)
  const refundMinor = MoneyTextSchema.safeParse(refundAmount.value)
  refundInvalid.value = asRefund.value && !refundMinor.success
  if (discountInvalid.value || cardInvalid.value || refundInvalid.value) return
  busy.value = true
  try {
    // A receipt's or refund's slip, printed once it is recorded when this
    // device prints them (SHF-7).
    let slip: Parameters<typeof printReceipt> | null = null
    if (asReceipt.value && openShiftId.value !== null) {
      const id = await receiptService.create({
        shiftId: openShiftId.value,
        payment: paymentChoice.value === 'split'
          ? { method: 'split', cardMinor: cardMinor.data ?? 0 }
          : { method: paymentChoice.value },
        discountMinor: discountMinor.data ?? 0,
        lines: movements.map((movement) => ({ productId: movement.productId, quantity: movement.quantity })),
      })
      slip = ['receipt', id]
      discount.value = ''
      cardPart.value = ''
    } else if (asRefund.value && openShiftId.value !== null) {
      const id = await refundService.create({
        shiftId: openShiftId.value,
        method: refundMethod.value,
        // Empty: the goods at their prices.
        ...(refundMinor.success && refundMinor.data !== null ? { amountMinor: refundMinor.data } : {}),
        lines: movements.map((movement) => ({ productId: movement.productId, quantity: movement.quantity })),
      })
      slip = ['refund', id]
      refundAmount.value = ''
    } else {
      await stockService.recordMovements(movements)
    }
    showInvalid.value = false
    emit('recorded', movements.length)
    if (slip && register.printReceipts) void printReceipt(...slip)
  } catch (e) {
    error.value = serviceErrorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="space-y-3">
    <p
      v-if="lines.length === 0"
      class="rounded-lg bg-surface p-6 text-center text-ink-subtle ring-1 ring-line"
    >
      {{ t('scan.listEmpty') }}
    </p>
    <template v-else>
      <ul
        ref="list-element"
        class="divide-y divide-line-soft rounded-xl bg-surface ring-1 ring-line"
      >
        <li
          v-for="{ line, name, stock, invalid: lineInvalid } in rows"
          :key="line.productId"
          class="flex flex-wrap items-center gap-3 px-4 py-3"
        >
          <div class="min-w-0 flex-1">
            <p class="font-medium wrap-anywhere">
              {{ name }}
            </p>
            <p
              v-if="stock"
              class="text-sm text-ink-muted"
            >
              {{ stock }}
            </p>
          </div>
          <label>
            <span class="sr-only">{{ t('scan.lineQuantity', { name }) }}</span>
            <AppInput
              :model-value="line.quantity"
              inputmode="decimal"
              class="w-24 text-right"
              :invalid="lineInvalid"
              @update:model-value="emit('setQuantity', line.productId, $event)"
            />
          </label>
          <AppButton
            variant="dangerLink"
            class="text-sm"
            @click="emit('remove', line.productId)"
          >
            {{ t('scan.remove') }}
          </AppButton>
        </li>
      </ul>
      <ErrorAlert v-if="error">
        {{ error }}
      </ErrorAlert>
      <NoOpenShift
        v-if="blocked && saleContext"
        :context="saleContext"
      />
      <div
        v-else-if="asReceipt"
        class="space-y-3"
      >
        <div class="flex flex-wrap items-center gap-3">
          <span
            class="text-sm font-medium"
            aria-hidden="true"
          >{{ t('scan.paymentMethod') }}</span>
          <SegmentedControl
            v-model="paymentChoice"
            :options="paymentOptions"
            :label="t('scan.paymentMethod')"
          />
        </div>
        <ReceiptDiscount
          v-model="discount"
          :subtotal-minor="subtotal"
          :invalid="discountInvalid"
        />
        <SplitPayment
          v-if="paymentChoice === 'split'"
          v-model="cardPart"
          :due-minor="due"
          :invalid="cardInvalid"
        />
      </div>
      <div
        v-else-if="asRefund"
        class="space-y-3"
      >
        <div class="flex flex-wrap items-center gap-3">
          <span
            class="text-sm font-medium"
            aria-hidden="true"
          >{{ t('refund.method') }}</span>
          <SegmentedControl
            v-model="refundMethod"
            :options="refundOptions"
            :label="t('refund.method')"
          />
        </div>
        <RefundAmount
          v-model="refundAmount"
          :at-prices-minor="subtotal"
          :invalid="refundInvalid"
        />
      </div>
      <AppButton
        class="
          w-full
          sm:w-auto
        "
        :disabled="busy || blocked"
        @click="record"
      >
        {{ confirmLabel }}
      </AppButton>
    </template>
  </section>
</template>
