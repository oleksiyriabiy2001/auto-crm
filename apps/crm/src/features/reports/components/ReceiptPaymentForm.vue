<script setup lang="ts">
import type { Id, PaymentMethod, Payments } from '@auto-crm/core'
import { paymentMethodsUsed, PaymentMethodSchema } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import AppSelect from '@/shared/components/AppSelect.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import FormField from '@/shared/components/FormField.vue'
import SplitPayment from '@/shared/components/SplitPayment.vue'
import { useNotice } from '@/shared/composables/useNotice'
import { paymentMethodLabel, serviceErrorMessage } from '@/shared/utils/labels'
import { MoneyTextSchema, toMoneyText } from '@/shared/utils/number-text'
import { receiptService } from '@/shared/services/receipt.service'

// An admin corrects how a receipt was paid (SHF-6), as a seller chooses it
// when selling: one way, or part by card and the rest in cash. Its total
// stays what was due.
const { receiptId, dueMinor, payments } = defineProps<{ receiptId: Id, dueMinor: number, payments: Payments }>()
const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const notice = useNotice()

const used = paymentMethodsUsed(payments)
const [only] = used
const choice = ref<PaymentMethod | 'split'>(used.length === 1 && only ? only : 'split')
const card = ref(used.length > 1 ? toMoneyText(payments.cardMinor) : '')
const cardInvalid = ref(false)
const error = ref<string | null>(null)
const submitting = ref(false)

const submit = async () => {
  const cardMinor = MoneyTextSchema.safeParse(card.value)
  cardInvalid.value = choice.value === 'split' && (!cardMinor.success || cardMinor.data === null)
  if (cardInvalid.value) return
  error.value = null
  submitting.value = true
  try {
    await receiptService.correctPayments(receiptId, choice.value === 'split'
      ? { method: 'split', cardMinor: cardMinor.data ?? 0 }
      : { method: choice.value })
    notice.notify('success', t('reports.shifts.receiptActions.paymentSaved'))
    emit('close')
  } catch (e) {
    error.value = serviceErrorMessage(e)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <form
    class="space-y-2 rounded-lg bg-surface-muted p-3"
    novalidate
    @submit.prevent="submit"
  >
    <div class="flex flex-wrap items-end gap-3">
      <FormField :label="t('reports.shifts.receiptActions.paymentLabel')">
        <AppSelect
          v-model="choice"
          class="w-40"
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
      </FormField>
      <SplitPayment
        v-if="choice === 'split'"
        v-model="card"
        :due-minor="dueMinor"
        :invalid="cardInvalid"
      />
      <AppButton
        type="submit"
        :disabled="submitting"
      >
        {{ t('reports.shifts.receiptActions.save') }}
      </AppButton>
      <AppButton
        variant="secondary"
        @click="emit('close')"
      >
        {{ t('reports.shifts.receiptActions.close') }}
      </AppButton>
    </div>
    <ErrorAlert v-if="error">
      {{ error }}
    </ErrorAlert>
  </form>
</template>
