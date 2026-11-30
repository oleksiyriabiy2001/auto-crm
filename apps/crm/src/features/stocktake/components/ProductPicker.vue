<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import type { ProductView } from '@/shared/services/product.service'

const { products } = defineProps<{ products: readonly ProductView[] }>()

const emit = defineEmits<{ pick: [productId: Id] }>()

// Finds a product by name or SKU, for parts that have no barcode.
const MAX_MATCHES = 8

const { t } = useI18n()
const search = shallowRef('')

const matches = computed(() => {
  const text = search.value.trim().toLocaleLowerCase('uk')
  if (text === '') return []
  return products
    .filter((product) => product.name.toLocaleLowerCase('uk').includes(text) || product.sku?.toLocaleLowerCase('uk').includes(text))
    .slice(0, MAX_MATCHES)
})

const pick = (productId: Id) => {
  emit('pick', productId)
  search.value = ''
}
</script>

<template>
  <div class="space-y-2">
    <label class="block">
      <span class="mb-1 block text-sm font-medium">{{ t('stocktake.addByName') }}</span>
      <AppInput
        v-model="search"
        type="search"
        :placeholder="t('stocktake.searchPlaceholder')"
        class="w-full"
      />
    </label>
    <p
      v-if="search.trim() !== '' && matches.length === 0"
      class="text-sm text-gray-500"
    >
      {{ t('stocktake.noMatches') }}
    </p>
    <ul
      v-else-if="matches.length > 0"
      class="divide-y divide-gray-100 rounded-xl bg-white ring-1 ring-gray-200"
    >
      <li
        v-for="product in matches"
        :key="product.id"
        class="flex items-center gap-3 px-4 py-2"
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
          @click="pick(product.id)"
        >
          {{ t('stocktake.add') }}
        </AppButton>
      </li>
    </ul>
  </div>
</template>
