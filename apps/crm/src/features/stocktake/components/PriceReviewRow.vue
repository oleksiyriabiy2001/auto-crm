<script setup lang="ts">
import { dayInZone } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import { formatDay, formatMoney, formatQuantity, SHOP_TIME_ZONE } from '@/shared/utils/format'
import { serviceErrorMessage, unitLabel } from '@/shared/utils/labels'
import { MoneyTextSchema, toMoneyText } from '@/shared/utils/number-text'
import type { ProductView } from '@/shared/services/product.service'
import { productService } from '@/shared/services/product.service'

// One idle product: what it costs, when it last sold, and its sale price to
// correct. Saving is an ordinary product edit, so the old price stays in the
// audit log.
const { product, lastSaleAt } = defineProps<{
  product: ProductView
  lastSaleAt: string | null
}>()

const { t } = useI18n()

const priceText = ref(toMoneyText(product.salePriceMinor))
const invalid = ref(false)
const error = ref<string | null>(null)
const saving = ref(false)
const saved = ref(false)

const stock = computed(() => `${formatQuantity(product.quantity)} ${unitLabel(product.unit)}`)
const cost = computed(() => (product.costPriceMinor === null ? t('stocktake.prices.noCost') : formatMoney(product.costPriceMinor, product.currency)))
const lastSale = computed(() => (lastSaleAt === null ? t('stocktake.prices.neverSold') : formatDay(dayInZone(lastSaleAt, SHOP_TIME_ZONE))))

const edit = (text: string) => {
  priceText.value = text
  saved.value = false
}

const save = async () => {
  error.value = null
  const price = MoneyTextSchema.safeParse(priceText.value)
  invalid.value = !price.success || price.data === null
  if (!price.success || price.data === null) return
  saving.value = true
  try {
    await productService.update(product.id, { salePriceMinor: price.data })
    saved.value = true
  } catch (e) {
    error.value = serviceErrorMessage(e)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <li class="space-y-2 px-4 py-3">
    <form
      class="flex flex-wrap items-center gap-x-4 gap-y-2"
      @submit.prevent="save"
    >
      <div class="min-w-0 flex-1">
        <p class="font-medium wrap-anywhere">
          {{ product.name }}
        </p>
        <p class="text-sm text-ink-muted">
          {{ t('stocktake.prices.details', { stock, cost, lastSale }) }}
        </p>
      </div>
      <label>
        <span class="sr-only">{{ t('stocktake.prices.price', { name: product.name }) }}</span>
        <AppInput
          :model-value="priceText"
          inputmode="decimal"
          class="w-28 text-right"
          :placeholder="t('stocktake.prices.pricePlaceholder')"
          :invalid="invalid"
          @update:model-value="edit"
        />
      </label>
      <AppButton
        type="submit"
        variant="secondary"
        size="sm"
        :disabled="saving"
      >
        {{ t('stocktake.prices.save') }}
      </AppButton>
      <span
        v-if="saved"
        class="text-sm text-success"
        role="status"
      >
        {{ t('stocktake.prices.saved') }}
      </span>
    </form>
    <p
      v-if="invalid"
      class="text-sm text-danger"
    >
      {{ t('stocktake.prices.invalid') }}
    </p>
    <p
      v-if="error"
      class="text-sm text-danger"
    >
      {{ error }}
    </p>
  </li>
</template>
