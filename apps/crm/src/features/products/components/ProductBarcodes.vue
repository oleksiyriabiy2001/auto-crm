<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { BarcodeTextSchema, symbologyOf } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import PendingBadge from '@/shared/components/PendingBadge.vue'
import { useCan } from '@/shared/composables/useCan'
import { useNotice } from '@/shared/composables/useNotice'
import { serviceErrorMessage } from '@/shared/utils/labels'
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
const notice = useNotice()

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

const add = async () => {
  const code = BarcodeTextSchema.safeParse(newBarcode.value)
  if (!code.success) return
  if (await run(() => productService.addBarcode(productId, { barcode: code.data, symbology: symbologyOf(code.data) }))) newBarcode.value = ''
}

// The line just disappears, so say which code went.
const remove = async (barcodeId: Id, code: string) => {
  if (await run(() => productService.removeBarcode(barcodeId))) {
    notice.notify('success', t('products.detail.barcodeRemovedNotice', { code }))
  }
}
</script>

<template>
  <div class="rounded-xl bg-surface p-4 ring-1 ring-line">
    <h2 class="mb-2 font-semibold">
      {{ t('products.fields.barcodes') }}
    </h2>
    <p
      v-if="barcodes.length === 0"
      class="text-sm text-ink-subtle"
    >
      {{ t('products.detail.noBarcodes') }}
    </p>
    <ul class="divide-y divide-line-soft">
      <li
        v-for="barcode in barcodes"
        :key="barcode.id"
        class="flex items-center gap-3 py-1.5"
      >
        <span class="min-w-0 tracking-wide wrap-anywhere">{{ barcode.barcode }}</span>
        <PendingBadge v-if="barcode.pending" />
        <AppButton
          v-if="can('editProduct')"
          variant="dangerLink"
          class="ml-auto text-sm"
          :disabled="busy"
          @click="remove(barcode.id, barcode.barcode)"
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
