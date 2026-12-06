<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import type { ProductRow } from '../product-row'
import { stockClass } from '../product-row'
import AppButton from '@/shared/components/AppButton.vue'
import PendingBadge from '@/shared/components/PendingBadge.vue'
import PlateCode from '@/shared/components/PlateCode.vue'

// Phones: the products as cards. They keep the order chosen in the table.
const { rows, restorable, busy } = defineProps<{
  rows: readonly ProductRow[]
  restorable?: boolean // deleted products, each with a restore button
  busy?: boolean
}>()
const emit = defineEmits<{ restore: [id: Id] }>()

const { t } = useI18n()
</script>

<template>
  <ul class="space-y-2">
    <li
      v-for="row in rows"
      :key="row.id"
      class="rounded-xl bg-surface p-3 ring-1 ring-line"
    >
      <div class="flex items-start justify-between gap-3">
        <span class="flex min-w-0 flex-wrap items-center gap-2 font-medium wrap-anywhere">
          <RouterLink
            :to="{ name: 'product', params: { id: row.id } }"
            class="
              text-ink
              hover:text-accent hover:underline
            "
          >
            {{ row.name }}
          </RouterLink>
          <PendingBadge v-if="row.pending" />
        </span>
        <span class="whitespace-nowrap">
          <span
            class="font-semibold"
            :class="stockClass(row.stock)"
          >{{ row.amount }}</span>
          <span class="ml-1 text-xs text-ink-subtle">{{ row.unit }}</span>
        </span>
      </div>
      <div class="mt-1 flex justify-between gap-3 text-sm text-ink-muted">
        <PlateCode
          v-if="row.sku"
          :code="row.sku"
        />
        <span v-else />
        <span class="whitespace-nowrap">{{ row.price ?? '' }}</span>
      </div>
      <AppButton
        v-if="restorable"
        variant="link"
        class="mt-2 text-sm"
        :disabled="busy"
        @click="emit('restore', row.id)"
      >
        {{ t('products.list.restore') }}
      </AppButton>
    </li>
  </ul>
</template>
