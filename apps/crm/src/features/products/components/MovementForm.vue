<script setup lang="ts">
import type { PaymentMethod } from '@auto-crm/core'
import { movementCapability, MovementTypeSchema, PaymentMethodSchema, receiptSubtotal, sumStock, toQuantityDelta } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import type { MovementForm as MovementFields } from '../products.schema'
import { invalidFields, MovementFormSchema } from '../products.schema'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import AppSelect from '@/shared/components/AppSelect.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import NoOpenShift from '@/shared/components/NoOpenShift.vue'
import ReceiptDiscount from '@/shared/components/ReceiptDiscount.vue'
import RefundAmount from '@/shared/components/RefundAmount.vue'
import SplitPayment from '@/shared/components/SplitPayment.vue'
import { useCan } from '@/shared/composables/useCan'
import { useNotice } from '@/shared/composables/useNotice'
import { useReceiptPrint } from '@/shared/composables/useReceiptPrint'
import { useSaleContext } from '@/shared/composables/useSaleContext'
import { formatQuantity } from '@/shared/utils/format'
import { movementTypeLabel, paymentMethodLabel, serviceErrorMessage, unitLabel } from '@/shared/utils/labels'
import { MoneyTextSchema } from '@/shared/utils/number-text'
import type { ProductView } from '@/shared/services/product.service'
import { receiptService } from '@/shared/services/receipt.service'
import { refundService } from '@/shared/services/refund.service'
import { stockService } from '@/shared/services/stock.service'
import { useRegisterStore } from '@/shared/stores/register.store'

// STK-1: record a movement. STK-3: adjustments need a note and the admin
// role, so staff only see receive, sale and consume. STK-2: a movement that
// takes stock below zero is warned about but saved. With shifts on, a sale is
// a one-line receipt in the device's open shift, with how the customer paid.
const { product } = defineProps<{ product: ProductView }>()

const { t } = useI18n()
const can = useCan()
const notice = useNotice()
const register = useRegisterStore()
const printReceipt = useReceiptPrint()

// A cancel comes only from cancelling a receipt in the shift report.
const types = computed(() => MovementTypeSchema.options.filter((type) => type !== 'cancel' && can(movementCapability(type))))
const form = reactive<MovementFields>({ type: 'receive', quantity: '', note: '' })
// The fields that failed validation, replaced on every submit.
const invalid = ref<Partial<Record<string, true>>>({})
const error = ref<string | null>(null)
const submitting = ref(false)
const formEl = useTemplateRef<HTMLFormElement>('form-element')
const saleContext = useSaleContext()
// One way, or in parts: the card part typed, the rest in cash.
const paymentChoice = ref<PaymentMethod | 'split'>('cash')
const cardPart = ref('')
const cardInvalid = ref(false)

const asReceipt = computed(() => form.type === 'sale' && Boolean(saleContext.value))
// With shifts on, a return is a refund: paid out one way, the amount as typed
// (empty for the goods at their prices).
const asRefund = computed(() => form.type === 'return' && Boolean(saleContext.value))
const refundMethod = ref<PaymentMethod>('cash')
const refundAmount = ref('')
const refundInvalid = ref(false)
const openShiftId = computed(() => (saleContext.value?.state === 'open' ? saleContext.value.shift?.id ?? null : null))
const blocked = computed(() => (asReceipt.value || asRefund.value) && openShiftId.value === null)
// A discount off the receipt, as typed, against the quantity at the product's
// price.
const discount = ref('')
const discountInvalid = ref(false)
const subtotal = computed(() => {
  const parsed = MovementFormSchema.safeParse({ ...form, note: form.note || 'x' })
  return parsed.success ? receiptSubtotal([{ quantityDelta: -parsed.data.quantity, unitPriceMinor: product.salePriceMinor }]) : 0
})
// What the customer pays: the sale less the discount typed so far.
const due = computed(() => {
  const parsed = MoneyTextSchema.safeParse(discount.value)
  return Math.max(subtotal.value - (parsed.success ? parsed.data ?? 0 : 0), 0)
})

// Only an adjustment takes a sign and needs a note (STK-3).
const isAdjustment = computed(() => form.type === 'adjustment')
const quantityPlaceholder = computed(() => (isAdjustment.value ? t('products.movement.signedPlaceholder') : t('products.detail.columns.quantity')))
const notePlaceholder = computed(() => (isAdjustment.value ? t('products.movement.noteRequired') : t('products.movement.noteOptional')))
const quantityError = computed(() => {
  if (!invalid.value.quantity) return null
  return isAdjustment.value ? t('products.movement.invalidSigned') : t('products.movement.invalidQuantity')
})
const noteError = computed(() => (invalid.value.note ? t('products.movement.noteMissing') : null))

// Stock after this movement, while the quantity typed is valid. A missing
// adjustment note does not change the stock, so the preview fills one in.
const stockAfter = computed(() => {
  const parsed = MovementFormSchema.safeParse({ ...form, note: form.note || 'x' })
  if (!parsed.success) return null
  return sumStock([{ quantityDelta: product.quantity }, { quantityDelta: toQuantityDelta(parsed.data.type, parsed.data.quantity) }])
})
const negativeWarning = computed(() => {
  if (stockAfter.value === null || stockAfter.value >= 0) return null
  return t('products.movement.willBeNegative', { quantity: `${formatQuantity(stockAfter.value)} ${unitLabel(product.unit)}` })
})

const submit = async () => {
  error.value = null
  const parsed = MovementFormSchema.safeParse(form)
  invalid.value = parsed.success ? {} : invalidFields(parsed.error)
  if (!parsed.success) {
    // The field's label holds the error, so a screen reader reads both.
    await nextTick()
    formEl.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }

  const discountMinor = MoneyTextSchema.safeParse(discount.value)
  discountInvalid.value = asReceipt.value && !discountMinor.success
  const cardMinor = MoneyTextSchema.safeParse(cardPart.value)
  cardInvalid.value = asReceipt.value && paymentChoice.value === 'split' && (!cardMinor.success || cardMinor.data === null)
  const refundMinor = MoneyTextSchema.safeParse(refundAmount.value)
  refundInvalid.value = asRefund.value && !refundMinor.success
  if (discountInvalid.value || cardInvalid.value || refundInvalid.value) return

  submitting.value = true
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
        lines: [{ productId: product.id, quantity: parsed.data.quantity }],
      })
      slip = ['receipt', id]
      discount.value = ''
      cardPart.value = ''
    } else if (asRefund.value && openShiftId.value !== null) {
      const id = await refundService.create({
        shiftId: openShiftId.value,
        method: refundMethod.value,
        ...(refundMinor.success && refundMinor.data !== null ? { amountMinor: refundMinor.data } : {}),
        lines: [{ productId: product.id, quantity: parsed.data.quantity }],
      })
      slip = ['refund', id]
      refundAmount.value = ''
    } else {
      await stockService.recordMovement({ productId: product.id, ...parsed.data })
    }
    notice.notify('success', t('products.movement.saved', { type: movementTypeLabel(parsed.data.type) }))
    if (slip && register.printReceipts) void printReceipt(...slip)
    form.quantity = ''
    form.note = ''
  } catch (e) {
    error.value = serviceErrorMessage(e)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <form
    ref="form-element"
    class="space-y-3 rounded-xl bg-surface p-4 ring-1 ring-line"
    novalidate
    @submit.prevent="submit"
  >
    <h2 class="font-semibold">
      {{ t('products.movement.title') }}
    </h2>

    <div
      class="
        grid gap-3
        sm:grid-cols-[auto_10rem_1fr_auto] sm:items-start
      "
    >
      <label class="block">
        <span class="sr-only">{{ t('products.detail.columns.type') }}</span>
        <AppSelect
          v-model="form.type"
          class="w-full"
        >
          <option
            v-for="option in types"
            :key="option"
            :value="option"
          >
            {{ movementTypeLabel(option) }}
          </option>
        </AppSelect>
      </label>
      <label class="block">
        <span class="sr-only">{{ t('products.detail.columns.quantity') }}</span>
        <AppInput
          v-model="form.quantity"
          inputmode="decimal"
          :placeholder="quantityPlaceholder"
          class="w-full"
          :invalid="invalid.quantity"
        />
        <span
          v-if="quantityError"
          class="mt-1 block text-sm text-danger"
        >
          {{ quantityError }}
        </span>
      </label>
      <!-- A receipt's lines have no note: how the customer paid takes its place. -->
      <label
        v-if="asReceipt"
        class="block"
      >
        <span class="sr-only">{{ t('products.movement.paymentMethod') }}</span>
        <AppSelect
          v-model="paymentChoice"
          class="w-full"
        >
          <option
            v-for="method in PaymentMethodSchema.options"
            :key="method"
            :value="method"
          >
            {{ paymentMethodLabel(method) }}
          </option>
          <option value="split">
            {{ t('receipt.split') }}
          </option>
        </AppSelect>
      </label>
      <label
        v-else-if="asRefund"
        class="block"
      >
        <span class="sr-only">{{ t('refund.method') }}</span>
        <AppSelect
          v-model="refundMethod"
          class="w-full"
        >
          <option
            v-for="method in PaymentMethodSchema.options"
            :key="method"
            :value="method"
          >
            {{ paymentMethodLabel(method) }}
          </option>
        </AppSelect>
      </label>
      <label
        v-else
        class="block"
      >
        <span class="sr-only">{{ t('products.detail.columns.note') }}</span>
        <AppInput
          v-model="form.note"
          :placeholder="notePlaceholder"
          class="w-full"
          :invalid="invalid.note"
        />
        <span
          v-if="noteError"
          class="mt-1 block text-sm text-danger"
        >{{ noteError }}</span>
      </label>
      <AppButton
        type="submit"
        :disabled="submitting || blocked"
      >
        {{ t('products.movement.submit') }}
      </AppButton>
    </div>

    <NoOpenShift
      v-if="blocked && saleContext"
      :context="saleContext"
    />
    <ReceiptDiscount
      v-else-if="asReceipt"
      v-model="discount"
      :subtotal-minor="subtotal"
      :invalid="discountInvalid"
    />
    <RefundAmount
      v-else-if="asRefund"
      v-model="refundAmount"
      :at-prices-minor="subtotal"
      :invalid="refundInvalid"
    />
    <SplitPayment
      v-if="asReceipt && !blocked && paymentChoice === 'split'"
      v-model="cardPart"
      :due-minor="due"
      :invalid="cardInvalid"
    />

    <p
      v-if="negativeWarning"
      class="text-sm text-warning"
    >
      {{ negativeWarning }}
    </p>
    <ErrorAlert v-if="error">
      {{ error }}
    </ErrorAlert>
  </form>
</template>
