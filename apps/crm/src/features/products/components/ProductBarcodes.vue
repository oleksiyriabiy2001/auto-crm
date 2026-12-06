<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { BarcodeTextSchema, symbologyOf } from '@auto-crm/core'
import { shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import PendingBadge from '@/shared/components/PendingBadge.vue'
import { useCan } from '@/shared/composables/useCan'
import { serviceErrorMessage } from '@/shared/labels'
import type { ProductDetail } from '@/shared/services/product.service'
import { productService } from '@/shared/services/product.service'

// A product's barcodes. Everyone adds them while the product is not deleted;
// admins remove them.
const { productId, barcodes, deleted } = defineProps<{
  productId: Id
  barcodes: ProductDetail['barcodes']
  deleted: boolean
}>()

const { t } = useI18n()
const can = useCan()

const newBarcode = shallowRef('')
const error = shallowRef<string | null>(null)
const busy = shallowRef(false)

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

const add = async () => {
  const code = BarcodeTextSchema.safeParse(newBarcode.value)
  if (!code.success) return
  if (await run(() => productService.addBarcode(productId, { barcode: code.data, symbology: symbologyOf(code.data) }))) newBarcode.value = ''
}

const remove = (barcodeId: Id) => run(() => productService.removeBarcode(barcodeId))
</script>

<template>
  <div class="rounded-xl bg-white p-4 ring-1 ring-gray-200">
    <h2 class="mb-2 font-semibold">
      {{ t('products.fields.barcodes') }}
    </h2>
    <p
      v-if="barcodes.length === 0"
      class="text-sm text-gray-500"
    >
      {{ t('products.detail.noBarcodes') }}
    </p>
    <ul class="divide-y divide-gray-100">
      <li
        v-for="barcode in barcodes"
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
          @click="remove(barcode.id)"
        >
          {{ t('products.detail.removeBarcode') }}
        </AppButton>
      </li>
    </ul>
    <form
      v-if="can('addBarcode') && !deleted"
      class="mt-3 flex gap-2"
      @submit.prevent="add"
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
    <ErrorAlert
      v-if="error"
      class="mt-3"
    >
      {{ error }}
    </ErrorAlert>
  </div>
</template>
