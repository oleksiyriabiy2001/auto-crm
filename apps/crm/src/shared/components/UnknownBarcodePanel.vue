<script setup lang="ts">
import { symbologyOf } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { useNotice } from '@/shared/composables/useNotice'
import { serviceErrorMessage } from '@/shared/utils/labels'
import { matchProducts } from '@/shared/utils/product-search'
import { productService } from '@/shared/services/product.service'

// SCN-4: a scanned code no product has. The user creates a product with it,
// or attaches it to a product that exists (a second barcode, e.g. the shop's
// own label). Both are open to every role.
const { code } = defineProps<{ code: string }>()
const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const router = useRouter()
const notice = useNotice()
const headingEl = useTemplateRef<HTMLElement>('heading-element')

const products = useLiveQuery(() => productService.list())
const search = ref('')
const error = ref<string | null>(null)
const busy = ref(false)

const matches = computed(() => matchProducts(products.data.value ?? [], search.value))
const noMatches = computed(() => search.value.trim() !== '' && matches.value.length === 0)

const create = async () => {
  emit('close')
  await router.push({ name: 'product-new', query: { barcode: code } })
}

const attach = async (productId: string, name: string) => {
  error.value = null
  busy.value = true
  try {
    await productService.addBarcode(productId, { barcode: code, symbology: symbologyOf(code) })
    notice.notify('success', t('scan.attached', { name }), { sound: true })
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
  headingEl.value?.focus()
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
      fixed inset-x-0 bottom-0 z-10 max-h-[80dvh] overflow-y-auto border-t border-line bg-surface
      p-4 shadow-lg
    "
    @keydown.esc="emit('close')"
  >
    <div class="mx-auto max-w-2xl space-y-3">
      <div class="flex items-start gap-3">
        <h2
          id="unknown-barcode-title"
          ref="heading-element"
          tabindex="-1"
          class="min-w-0 font-semibold wrap-anywhere outline-none"
        >
          {{ t('scan.unknownTitle') }} <span class="tracking-wide">{{ code }}</span>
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
      <p class="text-sm text-ink-muted">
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
          v-if="noMatches"
          class="text-sm text-ink-subtle"
        >
          {{ t('scan.noMatches') }}
        </p>
        <ul
          v-else
          class="divide-y divide-line-soft"
        >
          <li
            v-for="product in matches"
            :key="product.id"
            class="flex items-center gap-3 py-2"
          >
            <span class="min-w-0 wrap-anywhere">{{ product.name }}</span>
            <span
              v-if="product.sku"
              class="text-sm text-ink-subtle"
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
