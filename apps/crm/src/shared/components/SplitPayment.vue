<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import AppInput from './AppInput.vue'
import FormField from './FormField.vue'
import { formatMoney } from '@/shared/utils/format'
import { MoneyTextSchema } from '@/shared/utils/number-text'

// A receipt paid in parts: the card part as typed, and the cash rest of what
// is due. The caller parses the text when recording; the service refuses a
// card part above what is due.
const { dueMinor, invalid } = defineProps<{ dueMinor: number, invalid?: boolean }>()
const card = defineModel<string>({ required: true })

const { t } = useI18n()

const cashRest = computed(() => {
  const parsed = MoneyTextSchema.safeParse(card.value)
  const cardMinor = parsed.success ? parsed.data ?? 0 : 0
  return formatMoney(Math.max(dueMinor - cardMinor, 0), 'UAH')
})
</script>

<template>
  <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
    <FormField
      :label="t('receipt.card')"
      :error="invalid ? t('receipt.cardInvalid') : null"
    >
      <AppInput
        v-model="card"
        inputmode="decimal"
        class="w-32"
        :invalid="invalid"
      />
    </FormField>
    <p
      class="pb-2.5 text-sm"
      aria-live="polite"
    >
      {{ t('receipt.cashRest') }} <strong class="text-base">{{ cashRest }}</strong>
    </p>
  </div>
</template>
