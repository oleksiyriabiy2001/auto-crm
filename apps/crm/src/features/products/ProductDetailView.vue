<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { BarcodeTextSchema, symbologyOf } from '@auto-crm/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import MovementForm from './components/MovementForm.vue'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import PendingBadge from '@/shared/components/PendingBadge.vue'
import { useCan } from '@/shared/composables/useCan'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { formatDateTime, formatMoney, formatQuantity } from '@/shared/format'
import { movementTypeLabel, serviceErrorMessage, unitLabel } from '@/shared/labels'
import { categoryService } from '@/shared/services/category.service'
import { productService } from '@/shared/services/product.service'

// INV-2: a product with its stock, barcodes and movement history. Admins edit,
// delete and restore it (INV-4, INV-5) and remove barcodes; everyone adds them.
const { t } = useI18n()
const route = useRoute()
const can = useCan()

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

const newBarcode = ref('')
const error = ref<string | null>(null)
const busy = ref(false)

const run = async (action: () => Promise<unknown>): Promise<boolean> => {
  error.value = null
  busy.value = true
  try {
    await action()
    return true
  } catch (e) {
    error.value = serviceErrorMessage(e)
    return false
  } finally {
    busy.value = false
  }
}

const addBarcode = async () => {
  const code = BarcodeTextSchema.safeParse(newBarcode.value)
  if (!code.success) return
  if (await run(() => productService.addBarcode(id.value, { barcode: code.data, symbology: symbologyOf(code.data) }))) newBarcode.value = ''
}

const removeBarcode = (barcodeId: Id) => run(() => productService.removeBarcode(barcodeId))

const remove = async () => {
  if (window.confirm(t('products.detail.confirmDelete'))) await run(() => productService.delete(id.value))
}

const restore = () => run(() => productService.restore(id.value))

const quantityClass = computed(() => {
  if (product.value?.isNegativeStock) return 'text-red-700'
  if (product.value?.isLowStock) return 'text-amber-700'
  return ''
})
</script>

<template>
  <section class="space-y-4">
    <AppButton
      variant="link"
      class="text-sm"
      :to="{ name: 'products' }"
    >
      {{ t('products.detail.back') }}
    </AppButton>

    <ErrorAlert v-if="detail.error.value">
      {{ serviceErrorMessage(detail.error.value) }}
    </ErrorAlert>
    <p
      v-else-if="detail.data.value === undefined"
      class="text-gray-500"
    >
      {{ t('products.list.loading') }}
    </p>
    <ErrorAlert v-else-if="detail.data.value === null">
      {{ t('errors.service.notFound') }}
    </ErrorAlert>

    <template v-if="product && detail.data.value">
      <div class="flex flex-wrap items-center gap-3">
        <h1 class="min-w-0 text-2xl font-semibold wrap-anywhere">
          {{ product.name }}
        </h1>
        <PendingBadge v-if="product.pending" />
        <span
          v-if="isDeleted"
          class="rounded-full bg-gray-200 px-2 py-0.5 text-xs font-medium text-gray-700"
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

      <div
        class="
          grid gap-4
          md:grid-cols-3
        "
      >
        <div class="rounded-xl bg-white p-4 ring-1 ring-gray-200">
          <p class="text-sm text-gray-600">
            {{ t('products.detail.stock') }}
          </p>
          <p
            class="mt-1 text-3xl font-semibold"
            :class="quantityClass"
          >
            {{ formatQuantity(product.quantity) }} {{ unitLabel(product.unit) }}
          </p>
          <p
            v-if="product.isNegativeStock"
            class="mt-1 text-sm text-red-700"
          >
            {{ t('products.detail.negativeStock') }}
          </p>
          <p
            v-else-if="product.isLowStock"
            class="mt-1 text-sm text-amber-700"
          >
            {{ t('products.detail.lowStock') }}
          </p>
        </div>

        <dl
          class="
            grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl bg-white p-4 text-sm wrap-anywhere ring-1
            ring-gray-200
            md:col-span-2
          "
        >
          <dt class="text-gray-600">
            {{ t('products.fields.sku') }}
          </dt>
          <dd>{{ product.sku ?? '—' }}</dd>
          <dt class="text-gray-600">
            {{ t('products.fields.category') }}
          </dt>
          <dd>{{ categoryLabel ?? '—' }}</dd>
          <dt class="text-gray-600">
            {{ t('products.fields.salePrice') }}
          </dt>
          <dd>{{ product.salePriceMinor === null ? '—' : formatMoney(product.salePriceMinor, product.currency) }}</dd>
          <template v-if="showCost">
            <dt class="text-gray-600">
              {{ t('products.fields.costPrice') }}
            </dt>
            <dd>{{ product.costPriceMinor === null ? '—' : formatMoney(product.costPriceMinor, product.currency) }}</dd>
          </template>
          <dt class="text-gray-600">
            {{ t('products.fields.minStock') }}
          </dt>
          <dd>{{ product.minStock === null ? '—' : `${formatQuantity(product.minStock)} ${unitLabel(product.unit)}` }}</dd>
          <dt class="text-gray-600">
            {{ t('products.fields.locationNote') }}
          </dt>
          <dd>{{ product.locationNote ?? '—' }}</dd>
          <template v-if="product.description">
            <dt class="text-gray-600">
              {{ t('products.fields.description') }}
            </dt>
            <dd class="whitespace-pre-line">
              {{ product.description }}
            </dd>
          </template>
        </dl>
      </div>

      <MovementForm :product="product" />

      <div class="rounded-xl bg-white p-4 ring-1 ring-gray-200">
        <h2 class="mb-2 font-semibold">
          {{ t('products.fields.barcodes') }}
        </h2>
        <p
          v-if="detail.data.value.barcodes.length === 0"
          class="text-sm text-gray-500"
        >
          {{ t('products.detail.noBarcodes') }}
        </p>
        <ul class="divide-y divide-gray-100">
          <li
            v-for="barcode in detail.data.value.barcodes"
            :key="barcode.id"
            class="flex items-center gap-3 py-1.5"
          >
            <span class="min-w-0 font-mono wrap-anywhere">{{ barcode.barcode }}</span>
            <PendingBadge v-if="barcode.pending" />
            <AppButton
              v-if="can('editProduct')"
              variant="dangerLink"
              class="ml-auto text-sm"
              :disabled="busy"
              @click="removeBarcode(barcode.id)"
            >
              {{ t('products.detail.removeBarcode') }}
            </AppButton>
          </li>
        </ul>
        <form
          v-if="can('addBarcode') && !isDeleted"
          class="mt-3 flex gap-2"
          @submit.prevent="addBarcode"
        >
          <AppInput
            v-model="newBarcode"
            inputmode="numeric"
            :aria-label="t('products.fields.barcode')"
            :placeholder="t('products.fields.barcode')"
            class="min-w-0 flex-1"
          />
          <AppButton
            type="submit"
            variant="secondary"
            :disabled="busy"
          >
            {{ t('products.detail.addBarcode') }}
          </AppButton>
        </form>
      </div>

      <div class="rounded-xl bg-white p-4 ring-1 ring-gray-200">
        <h2 class="mb-2 font-semibold">
          {{ t('products.detail.history') }}
        </h2>
        <p
          v-if="detail.data.value.movements.length === 0"
          class="text-sm text-gray-500"
        >
          {{ t('products.detail.noMovements') }}
        </p>
        <div
          v-else
          class="overflow-x-auto"
        >
          <table class="w-full text-sm">
            <thead class="text-left text-gray-600">
              <tr>
                <th class="py-1.5 pr-4 font-medium">
                  {{ t('products.detail.columns.date') }}
                </th>
                <th class="py-1.5 pr-4 font-medium">
                  {{ t('products.detail.columns.type') }}
                </th>
                <th class="py-1.5 pr-4 text-right font-medium">
                  {{ t('products.detail.columns.quantity') }}
                </th>
                <th class="py-1.5 pr-4 text-right font-medium">
                  {{ t('products.detail.columns.price') }}
                </th>
                <th
                  v-if="showCost"
                  class="py-1.5 pr-4 text-right font-medium"
                >
                  {{ t('products.detail.columns.cost') }}
                </th>
                <th class="py-1.5 font-medium">
                  {{ t('products.detail.columns.note') }}
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr
                v-for="movement in detail.data.value.movements"
                :key="movement.id"
              >
                <td class="py-1.5 pr-4 whitespace-nowrap">
                  {{ formatDateTime(movement.occurredAt) }}
                </td>
                <td class="py-1.5 pr-4">
                  <span class="flex flex-wrap items-center gap-2">
                    {{ movementTypeLabel(movement.type) }}
                    <PendingBadge v-if="movement.pending" />
                  </span>
                </td>
                <td
                  class="py-1.5 pr-4 text-right whitespace-nowrap"
                  :class="movement.quantityDelta < 0 ? 'text-red-700' : 'text-green-700'"
                >
                  {{ movement.quantityDelta > 0 ? '+' : '' }}{{ formatQuantity(movement.quantityDelta) }}
                </td>
                <td class="py-1.5 pr-4 text-right whitespace-nowrap">
                  {{ movement.unitPriceMinor === null ? '—' : formatMoney(movement.unitPriceMinor, movement.currency) }}
                </td>
                <td
                  v-if="showCost"
                  class="py-1.5 pr-4 text-right whitespace-nowrap"
                >
                  {{ movement.unitCostMinor === null ? '—' : formatMoney(movement.unitCostMinor, movement.currency) }}
                </td>
                <td class="min-w-40 py-1.5 wrap-anywhere text-gray-600">
                  {{ movement.note ?? '' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </section>
</template>
