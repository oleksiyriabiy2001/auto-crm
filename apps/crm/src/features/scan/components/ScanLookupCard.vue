<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import PlateCode from '@/shared/components/PlateCode.vue'
import { formatMoney, formatQuantity } from '@/shared/utils/format'
import { unitLabel } from '@/shared/utils/labels'
import type { ProductView } from '@/shared/services/product.service'

// Lookup mode: what the scanned product is, how many are in stock, its price
// and where it lies.
const { product } = defineProps<{ product: ProductView }>()

const { t } = useI18n()

const stock = computed(() => `${formatQuantity(product.quantity)} ${unitLabel(product.unit)}`)
const stockColour = computed(() => {
  if (product.isNegativeStock) return 'text-danger'
  if (product.isLowStock) return 'text-warning'
  return ''
})
const price = computed(() => (product.salePriceMinor === null ? null : formatMoney(product.salePriceMinor, product.currency)))
</script>

<template>
  <article class="space-y-3 rounded-xl bg-surface p-4 ring-1 ring-line">
    <h2 class="text-xl font-bold tracking-tight wrap-anywhere">
      {{ product.name }}
    </h2>
    <PlateCode
      v-if="product.sku"
      :code="product.sku"
      size="lg"
    />
    <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      <dt class="text-ink-muted">
        {{ t('scan.stock') }}
      </dt>
      <dd
        class="text-2xl font-bold tracking-tight"
        :class="stockColour"
      >
        {{ stock }}
      </dd>
      <template v-if="price">
        <dt class="text-ink-muted">
          {{ t('scan.price') }}
        </dt>
        <dd>{{ price }}</dd>
      </template>
      <template v-if="product.locationNote">
        <dt class="text-ink-muted">
          {{ t('scan.location') }}
        </dt>
        <dd class="wrap-anywhere">
          {{ product.locationNote }}
        </dd>
      </template>
    </dl>
    <AppButton
      variant="secondary"
      :to="{ name: 'product', params: { id: product.id } }"
    >
      {{ t('scan.openProduct') }}
    </AppButton>
  </article>
</template>
