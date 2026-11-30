<script setup lang="ts">
import { symbologyOf } from '@auto-crm/core'
import { computed, onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { useScanFeedback } from '@/shared/composables/useScanFeedback'
import { serviceErrorMessage } from '@/shared/labels'
import { productService } from '@/shared/services/product.service'

// SCN-4: a scanned code no product has. The user creates a product with it,
// or attaches it to a product that exists (a second barcode, e.g. the shop's
// own label). Both are open to every role.
const { code } = defineProps<{ code: string }>()
const emit = defineEmits<{ close: [] }>()

const MAX_MATCHES = 8

const { t } = useI18n()
const router = useRouter()
const feedback = useScanFeedback()
const heading = useTemplateRef<HTMLElement>('heading')

const products = useLiveQuery(() => productService.list())
const search = shallowRef('')
const error = shallowRef<string | null>(null)
const busy = shallowRef(false)

const matches = computed(() => {
  const text = search.value.trim().toLocaleLowerCase('uk')
  if (text === '') return []
  return (products.data.value ?? [])
    .filter((product) => product.name.toLocaleLowerCase('uk').includes(text) || product.sku?.toLocaleLowerCase('uk').includes(text))
    .slice(0, MAX_MATCHES)
})

const create = async () => {
  emit('close')
  await router.push({ name: 'product-new', query: { barcode: code } })
}

const attach = async (productId: string, name: string) => {
  error.value = null
  busy.value = true
  try {
    await productService.addBarcode(productId, { barcode: code, symbology: symbologyOf(code) })
    feedback.signal('found', t('scan.attached', { name }))
    emit('close')
    await router.push({ name: 'product', params: { id: productId } })
  } catch (e) {
    error.value = serviceErrorMessage(e)
  } finally {
    busy.value = false
  }
}

// Focus moves into the panel, and back where it was when the panel closes, so
// keyboard users carry on from the same place. After "create" or "attach" the
// route change then moves it to the new page's heading.
const returnFocusTo = document.activeElement
onMounted(() => {
  heading.value?.focus()
})
onBeforeUnmount(() => {
  if (returnFocusTo instanceof HTMLElement && returnFocusTo !== document.body && returnFocusTo.isConnected) returnFocusTo.focus()
})
</script>

<template>
  <section
    role="dialog"
    aria-labelledby="unknown-barcode-title"
    class="
      fixed inset-x-0 bottom-0 z-10 max-h-[80dvh] overflow-y-auto border-t border-gray-200 bg-white
      p-4 shadow-lg
    "
    @keydown.esc="emit('close')"
  >
    <div class="mx-auto max-w-2xl space-y-3">
      <div class="flex items-start gap-3">
        <h2
          id="unknown-barcode-title"
          ref="heading"
          tabindex="-1"
          class="min-w-0 font-semibold wrap-anywhere outline-none"
        >
          {{ t('scan.unknownTitle') }} <span class="font-mono">{{ code }}</span>
        </h2>
        <AppButton
          variant="secondary"
          size="sm"
          class="ml-auto"
          @click="emit('close')"
        >
          {{ t('scan.close') }}
        </AppButton>
      </div>
      <p class="text-sm text-gray-600">
        {{ t('scan.unknownHint') }}
      </p>
      <AppButton @click="create">
        {{ t('scan.create') }}
      </AppButton>

      <div class="space-y-2">
        <label class="block">
          <span class="mb-1 block text-sm font-medium">{{ t('scan.attachTitle') }}</span>
          <AppInput
            v-model="search"
            type="search"
            :placeholder="t('scan.search')"
            class="w-full"
          />
        </label>
        <ErrorAlert v-if="error">
          {{ error }}
        </ErrorAlert>
        <p
          v-if="search.trim() !== '' && matches.length === 0"
          class="text-sm text-gray-500"
        >
          {{ t('scan.noMatches') }}
        </p>
        <ul
          v-else
          class="divide-y divide-gray-100"
        >
          <li
            v-for="product in matches"
            :key="product.id"
            class="flex items-center gap-3 py-2"
          >
            <span class="min-w-0 wrap-anywhere">{{ product.name }}</span>
            <span
              v-if="product.sku"
              class="text-sm text-gray-500"
            >{{ product.sku }}</span>
            <AppButton
              variant="secondary"
              size="sm"
              class="ml-auto shrink-0"
              :disabled="busy"
              @click="attach(product.id, product.name)"
            >
              {{ t('scan.attach') }}
            </AppButton>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>
