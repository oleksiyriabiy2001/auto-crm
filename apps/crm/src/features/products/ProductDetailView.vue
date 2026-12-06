<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'
import type { Id } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import MovementForm from './components/MovementForm.vue'
import MovementHistory from './components/MovementHistory.vue'
import ProductBarcodes from './components/ProductBarcodes.vue'
import ProductSummary from './components/ProductSummary.vue'
import AppButton from '@/shared/components/AppButton.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import PendingBadge from '@/shared/components/PendingBadge.vue'
import { useCan } from '@/shared/composables/useCan'
import { useConfirm } from '@/shared/composables/useConfirm'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { serviceErrorMessage } from '@/shared/utils/labels'
import { categoryService } from '@/shared/services/category.service'
import { productService } from '@/shared/services/product.service'

// INV-2: a product with its stock, barcodes and movement history. Admins edit,
// delete and restore it (INV-4, INV-5).
const { t } = useI18n()
const route = useRoute()
const can = useCan()
const confirm = useConfirm()

const id = computed<Id>(() => String(route.params.id))
// Null once the product turns out not to exist; undefined while loading.
const detail = useLiveQuery(async () => (await productService.get(id.value)) ?? null, [id])
const categories = useLiveQuery(() => categoryService.list())

const product = computed(() => detail.data.value?.product)
const isDeleted = computed(() => (product.value?.deletedAt ?? null) !== null)
const categoryLabel = computed(() => {
  const categoryId = product.value?.categoryId
  if (!categoryId) return null
  return categories.data.value?.find((category) => category.id === categoryId)?.path.join(' / ') ?? t('products.detail.deletedCategory')
})
const showCost = computed(() => can('viewReports'))
const loadError = computed(() => (detail.error.value ? serviceErrorMessage(detail.error.value) : null))

const error = ref<string | null>(null)
const busy = ref(false)

const run = async (action: () => Promise<unknown>) => {
  error.value = null
  busy.value = true
  try {
    await action()
  } catch (e) {
    error.value = serviceErrorMessage(e)
  } finally {
    busy.value = false
  }
}

const remove = async () => {
  const confirmed = await confirm({ message: t('products.detail.confirmDelete'), confirmLabel: t('products.detail.delete'), destructive: true })
  if (confirmed) await run(() => productService.delete(id.value))
}

const restore = () => run(() => productService.restore(id.value))
</script>

<template>
  <section class="space-y-4">
    <AppButton
      variant="link"
      class="text-sm"
      :to="{ name: 'products' }"
    >
      <ArrowLeft :size="16" />
      {{ t('products.detail.back') }}
    </AppButton>

    <ErrorAlert v-if="loadError">
      {{ loadError }}
    </ErrorAlert>
    <p
      v-else-if="detail.data.value === undefined"
      class="text-ink-subtle"
    >
      {{ t('products.list.loading') }}
    </p>
    <ErrorAlert v-else-if="detail.data.value === null">
      {{ t('errors.service.notFound') }}
    </ErrorAlert>

    <template v-if="product && detail.data.value">
      <div class="flex flex-wrap items-center gap-3">
        <h1 class="min-w-0 text-2xl font-bold tracking-tight wrap-anywhere">
          {{ product.name }}
        </h1>
        <PendingBadge v-if="product.pending" />
        <span
          v-if="isDeleted"
          class="rounded-full bg-line px-2 py-0.5 text-xs font-medium text-ink-muted"
        >
          {{ t('products.detail.deleted') }}
        </span>
        <div class="ml-auto flex flex-wrap gap-2">
          <AppButton
            v-if="can('viewReports')"
            variant="secondary"
            size="sm"
            :to="{ name: 'audit', query: { product: id } }"
          >
            {{ t('products.detail.auditHistory') }}
          </AppButton>
          <AppButton
            v-if="can('editProduct')"
            variant="secondary"
            size="sm"
            :to="{ name: 'product-edit', params: { id } }"
          >
            {{ t('products.detail.edit') }}
          </AppButton>
          <template v-if="can('deleteProduct')">
            <AppButton
              v-if="isDeleted"
              variant="secondary"
              size="sm"
              :disabled="busy"
              @click="restore"
            >
              {{ t('products.list.restore') }}
            </AppButton>
            <AppButton
              v-else
              variant="danger"
              size="sm"
              :disabled="busy"
              @click="remove"
            >
              {{ t('products.detail.delete') }}
            </AppButton>
          </template>
        </div>
      </div>

      <ErrorAlert v-if="error">
        {{ error }}
      </ErrorAlert>

      <ProductSummary
        :product="product"
        :category-label="categoryLabel"
        :show-cost="showCost"
      />
      <MovementForm :product="product" />
      <ProductBarcodes
        :product-id="id"
        :barcodes="detail.data.value.barcodes"
        :deleted="isDeleted"
      />
      <MovementHistory
        :movements="detail.data.value.movements"
        :show-cost="showCost"
      />
    </template>
  </section>
</template>
