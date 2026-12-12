<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import PlateCode from '@/shared/components/PlateCode.vue'
import { formatMoney, formatQuantity } from '@/shared/utils/format'
import { unitLabel } from '@/shared/utils/labels'
import type { ProductView } from '@/shared/services/product.service'

// The product's stock, with a warning when it is low or negative (STK-2), and
// its details. Cost is shown only to roles that may see it.
const { product, categoryLabel, showCost } = defineProps<{
  product: ProductView
  categoryLabel: string | null
  showCost: boolean
}>()

const { t } = useI18n()

const money = (minor: number | null): string => (minor === null ? '—' : formatMoney(minor, product.currency))
const quantity = (value: number): string => `${formatQuantity(value)} ${unitLabel(product.unit)}`

const stock = computed(() => {
  if (product.isNegativeStock) return { colour: 'text-danger', warning: t('products.detail.negativeStock') }
  if (product.isLowStock) return { colour: 'text-warning', warning: t('products.detail.lowStock') }
  return { colour: '', warning: null }
})

// The product's own threshold, else the shop's default, said as such.
const minStock = computed(() => {
  if (product.minStock !== null) return quantity(product.minStock)
  if (product.lowStockThreshold !== null) return t('products.detail.defaultMinStock', { quantity: quantity(product.lowStockThreshold) })
  return '—'
})

interface DetailRow { label: string, value: string, multiline?: boolean, code?: boolean }

const details = computed(() => {
  const rows: DetailRow[] = [
    product.sku ? { label: t('products.fields.sku'), value: product.sku, code: true } : { label: t('products.fields.sku'), value: '—' },
    { label: t('products.fields.category'), value: categoryLabel ?? '—' },
    { label: t('products.fields.salePrice'), value: money(product.salePriceMinor) },
    ...(showCost ? [{ label: t('products.fields.costPrice'), value: money(product.costPriceMinor) }] : []),
    { label: t('products.fields.minStock'), value: minStock.value },
    { label: t('products.fields.locationNote'), value: product.locationNote ?? '—' },
  ]
  return product.description ? [...rows, { label: t('products.fields.description'), value: product.description, multiline: true }] : rows
})
</script>

<template>
  <div
    class="
      grid gap-4
      md:grid-cols-[minmax(12rem,auto)_1fr] md:items-start
    "
  >
    <div class="rounded-xl bg-surface p-4 ring-1 ring-line">
      <p class="text-sm text-ink-muted">
        {{ t('products.detail.stock') }}
      </p>
      <p
        class="mt-1 text-3xl font-semibold"
        :class="stock.colour"
      >
        {{ quantity(product.quantity) }}
      </p>
      <p
        v-if="stock.warning"
        class="mt-1 text-sm"
        :class="stock.colour"
      >
        {{ stock.warning }}
      </p>
    </div>

    <dl
      class="
        grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl bg-surface p-4 text-sm wrap-anywhere ring-1
        ring-line
      "
    >
      <template
        v-for="row in details"
        :key="row.label"
      >
        <dt class="text-ink-muted">
          {{ row.label }}
        </dt>
        <dd :class="row.multiline && 'whitespace-pre-line'">
          <PlateCode
            v-if="row.code"
            :code="row.value"
          />
          <template v-else>
            {{ row.value }}
          </template>
        </dd>
      </template>
    </dl>
  </div>
</template>
