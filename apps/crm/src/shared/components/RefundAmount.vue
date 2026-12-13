<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import AppInput from './AppInput.vue'
import FormField from './FormField.vue'
import { formatMoney } from '@/shared/utils/format'

// The money given back for returned goods, as typed. Left empty, it is the
// goods at their current prices, shown next to it; the seller types another
// amount when that is what was agreed (it was sold with a discount, say).
const { atPricesMinor, invalid } = defineProps<{ atPricesMinor: number, invalid?: boolean }>()
const amount = defineModel<string>({ required: true })

const { t } = useI18n()

const atPrices = computed(() => formatMoney(atPricesMinor, 'UAH'))
</script>

<template>
  <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
    <FormField
      :label="t('refund.amount')"
      :error="invalid ? t('refund.amountInvalid') : null"
    >
      <AppInput
        v-model="amount"
        inputmode="decimal"
        class="w-32"
        :placeholder="atPrices"
        :invalid="invalid"
      />
    </FormField>
    <p
      class="pb-2.5 text-sm"
      aria-live="polite"
    >
      {{ t('refund.atPrices') }} <strong class="text-base">{{ atPrices }}</strong>
    </p>
  </div>
</template>
