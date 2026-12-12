<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import AppInput from './AppInput.vue'
import FormField from './FormField.vue'
import { formatMoney } from '@/shared/utils/format'
import { MoneyTextSchema } from '@/shared/utils/number-text'

// A fixed discount off a whole receipt, as typed, and what the customer pays:
// the receipt's priced lines at their prices, less the discount. The caller
// parses the text when recording; the service refuses more than the lines.
const { subtotalMinor, invalid } = defineProps<{ subtotalMinor: number, invalid?: boolean }>()
const discount = defineModel<string>({ required: true })

const { t } = useI18n()

const toPay = computed(() => {
  const parsed = MoneyTextSchema.safeParse(discount.value)
  const discountMinor = parsed.success ? parsed.data ?? 0 : 0
  return formatMoney(Math.max(subtotalMinor - discountMinor, 0), 'UAH')
})
</script>

<template>
  <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
    <FormField
      :label="t('receipt.discount')"
      :error="invalid ? t('receipt.discountInvalid') : null"
    >
      <AppInput
        v-model="discount"
        inputmode="decimal"
        class="w-32"
        :invalid="invalid"
      />
    </FormField>
    <p
      class="pb-2.5 text-sm"
      aria-live="polite"
    >
      {{ t('receipt.toPay') }} <strong class="text-base">{{ toPay }}</strong>
    </p>
  </div>
</template>
