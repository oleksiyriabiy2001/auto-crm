<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import { useProductsStore } from '../products.store'
import AppInput from '@/shared/components/AppInput.vue'
import AppSelect from '@/shared/components/AppSelect.vue'

// Search, category and the low-stock switch. They edit the list's filter in
// the store, so it is still set when the user comes back to the list.
defineProps<{ categories: readonly { id: Id, label: string }[] }>()

const { t } = useI18n()
const store = useProductsStore()
</script>

<template>
  <div class="flex flex-wrap items-end gap-3">
    <label class="min-w-56 flex-1">
      <span class="sr-only">{{ t('products.list.search') }}</span>
      <AppInput
        v-model="store.filter.search"
        type="search"
        :placeholder="t('products.list.search')"
        class="w-full"
      />
    </label>
    <label class="max-w-full min-w-0">
      <span class="sr-only">{{ t('products.list.category') }}</span>
      <AppSelect v-model="store.filter.categoryId">
        <option :value="null">
          {{ t('products.list.allCategories') }}
        </option>
        <option
          v-for="category in categories"
          :key="category.id"
          :value="category.id"
        >
          {{ category.label }}
        </option>
      </AppSelect>
    </label>
    <label class="flex items-center gap-2 py-2 text-sm">
      <input
        v-model="store.filter.lowStockOnly"
        type="checkbox"
        class="size-4"
      >
      {{ t('products.list.lowStockOnly') }}
    </label>
  </div>
</template>
