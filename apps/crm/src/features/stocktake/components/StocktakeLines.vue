<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { countDifference } from '@auto-crm/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type { StocktakeLine } from '../stocktake-list'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import { formatQuantity } from '@/shared/utils/format'
import { unitLabel } from '@/shared/utils/labels'
import { QuantityTextSchema } from '@/shared/utils/number-text'
import type { ProductView } from '@/shared/services/product.service'

// The counted products: what the ledger said when each was counted, what was
// counted, and the difference the stocktake will apply.
const { lines, products, invalid } = defineProps<{
  lines: readonly StocktakeLine[]
  products: ReadonlyMap<Id, ProductView>
  invalid: ReadonlySet<Id>
}>()
const emit = defineEmits<{
  setCounted: [productId: Id, counted: string]
  remove: [productId: Id]
}>()

const { t } = useI18n()

const rows = computed(() => lines.map((line) => {
  const product = products.get(line.productId) ?? null
  const unit = product ? ` ${unitLabel(product.unit)}` : ''
  const counted = QuantityTextSchema.safeParse(line.counted)
  const difference = counted.success && counted.data !== null ? countDifference(counted.data, line.stockWhenCounted) : null
  return {
    line,
    name: product?.name ?? t('stocktake.unknownProduct'),
    expected: `${formatQuantity(line.stockWhenCounted)}${unit}`,
    difference: difference === null ? null : `${difference > 0 ? '+' : ''}${formatQuantity(difference)}${unit}`,
    differenceClass: difference === null || difference === 0 ? 'text-gray-500' : difference < 0 ? 'text-red-700' : 'text-green-700',
  }
}))
</script>

<template>
  <ul class="divide-y divide-gray-100 rounded-xl bg-white ring-1 ring-gray-200">
    <li
      v-for="row in rows"
      :key="row.line.productId"
      class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
    >
      <div class="min-w-0 flex-1">
        <p class="font-medium wrap-anywhere">
          {{ row.name }}
        </p>
        <p class="text-sm text-gray-600">
          {{ t('stocktake.expected', { quantity: row.expected }) }}
        </p>
      </div>
      <label>
        <span class="sr-only">{{ t('stocktake.counted', { name: row.name }) }}</span>
        <AppInput
          :model-value="row.line.counted"
          inputmode="decimal"
          class="w-24 text-right"
          :placeholder="t('stocktake.countedPlaceholder')"
          :invalid="invalid.has(row.line.productId)"
          @update:model-value="emit('setCounted', row.line.productId, $event)"
        />
      </label>
      <span
        class="w-24 text-right text-sm whitespace-nowrap"
        :class="row.differenceClass"
      >
        <span class="sr-only">{{ t('stocktake.difference') }}</span>
        {{ row.difference ?? t('stocktake.noDifference') }}
      </span>
      <AppButton
        variant="dangerLink"
        class="text-sm"
        @click="emit('remove', row.line.productId)"
      >
        {{ t('stocktake.remove') }}
      </AppButton>
    </li>
  </ul>
</template>
