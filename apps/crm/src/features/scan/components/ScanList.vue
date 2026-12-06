<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

import type { ListMode, ScanLine } from '../scan-list'
import { toMovements } from '../scan-list'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { formatQuantity } from '@/shared/utils/format'
import { serviceErrorMessage, unitLabel } from '@/shared/utils/labels'
import type { ProductView } from '@/shared/services/product.service'
import { stockService } from '@/shared/services/stock.service'

// A receive, sale or consume list: quantities can be corrected before the
// whole list is recorded as movements, all or nothing.
const { mode, lines, products } = defineProps<{
  mode: ListMode
  lines: readonly ScanLine[]
  products: ReadonlyMap<Id, ProductView>
}>()
const emit = defineEmits<{
  setQuantity: [productId: Id, quantity: string]
  remove: [productId: Id]
  recorded: [count: number]
}>()

const { t } = useI18n()
const listEl = useTemplateRef<HTMLElement>('list')
const error = ref<string | null>(null)
const showInvalid = ref(false)
const busy = ref(false)

const invalid = computed(() => new Set(toMovements(lines, mode).invalid))
const rows = computed(() => lines.map((line) => {
  const product = products.get(line.productId) ?? null
  return {
    line,
    name: product?.name ?? t('scan.unknownProductLine'),
    stock: product ? t('scan.inStock', { quantity: `${formatQuantity(product.quantity)} ${unitLabel(product.unit)}` }) : null,
    invalid: showInvalid.value && invalid.value.has(line.productId),
  }
}))

const confirmLabel = computed(() => {
  switch (mode) {
    case 'receive':
      return t('scan.confirm.receive', { count: lines.length })
    case 'sale':
      return t('scan.confirm.sale', { count: lines.length })
    case 'consume':
      return t('scan.confirm.consume', { count: lines.length })
  }
})

const record = async () => {
  error.value = null
  const { movements } = toMovements(lines, mode)
  if (invalid.value.size > 0) {
    showInvalid.value = true
    error.value = t('scan.fixQuantities')
    await nextTick()
    listEl.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }
  busy.value = true
  try {
    await stockService.recordMovements(movements)
    showInvalid.value = false
    emit('recorded', movements.length)
  } catch (e) {
    error.value = serviceErrorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="space-y-3">
    <p
      v-if="lines.length === 0"
      class="rounded-lg bg-white p-6 text-center text-gray-500 ring-1 ring-gray-200"
    >
      {{ t('scan.listEmpty') }}
    </p>
    <template v-else>
      <ul
        ref="list"
        class="divide-y divide-gray-100 rounded-xl bg-white ring-1 ring-gray-200"
      >
        <li
          v-for="{ line, name, stock, invalid: lineInvalid } in rows"
          :key="line.productId"
          class="flex flex-wrap items-center gap-3 px-4 py-3"
        >
          <div class="min-w-0 flex-1">
            <p class="font-medium wrap-anywhere">
              {{ name }}
            </p>
            <p
              v-if="stock"
              class="text-sm text-gray-600"
            >
              {{ stock }}
            </p>
          </div>
          <label>
            <span class="sr-only">{{ t('scan.lineQuantity', { name }) }}</span>
            <AppInput
              :model-value="line.quantity"
              inputmode="decimal"
              class="w-24 text-right"
              :invalid="lineInvalid"
              @update:model-value="emit('setQuantity', line.productId, $event)"
            />
          </label>
          <AppButton
            variant="dangerLink"
            class="text-sm"
            @click="emit('remove', line.productId)"
          >
            {{ t('scan.remove') }}
          </AppButton>
        </li>
      </ul>
      <ErrorAlert v-if="error">
        {{ error }}
      </ErrorAlert>
      <AppButton
        class="
          w-full
          sm:w-auto
        "
        :disabled="busy"
        @click="record"
      >
        {{ confirmLabel }}
      </AppButton>
    </template>
  </section>
</template>
