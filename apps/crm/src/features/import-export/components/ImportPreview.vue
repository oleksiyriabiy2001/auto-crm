<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { changeLabel, problemLabel } from '../import-export.labels'
import type { ImportPlan, ProductUpdate } from '../import-plan'
import { formatQuantity } from '@/shared/utils/format'

const { plan, names } = defineProps<{ plan: ImportPlan, names: ReadonlyMap<Id, string> }>()

// What the import will do: counts per kind, then every row that changes
// something or cannot be imported, with the reason.
const MAX_SHOWN = 200

const { t } = useI18n()

const counts = computed(() => {
  const count = { create: 0, update: 0, unchanged: 0, error: 0 }
  for (const row of plan.rows) count[row.kind] += 1
  return count
})

const shown = computed(() => plan.rows
  .filter((row) => row.kind !== 'unchanged')
  .slice(0, MAX_SHOWN)
  .map((row) => {
    switch (row.kind) {
      case 'create':
        return {
          line: row.line, tone: 'text-green-700', kind: t('importExport.kinds.create'), name: row.fields.name,
          detail: row.quantity !== null && row.quantity > 0 ? t('importExport.preview.opening', { quantity: formatQuantity(row.quantity) }) : '',
        }
      case 'update':
        return {
          line: row.line, tone: 'text-blue-700', kind: t('importExport.kinds.update'), name: names.get(row.productId) ?? '',
          detail: [
            ...(Object.keys(row.changes) as (keyof ProductUpdate)[]).map(changeLabel),
            ...(row.newBarcodes.length > 0 ? [t('importExport.preview.newBarcodes', { count: row.newBarcodes.length })] : []),
            ...(row.quantityIgnored ? [t('importExport.preview.quantityIgnored')] : []),
          ].join(', '),
        }
      case 'error':
        return { line: row.line, tone: 'text-red-700', kind: t('importExport.kinds.error'), name: '', detail: row.problems.map(problemLabel).join('; ') }
    }
  }))
const hiddenCount = computed(() => plan.rows.filter((row) => row.kind !== 'unchanged').length - shown.value.length)
</script>

<template>
  <div class="space-y-3">
    <dl class="flex flex-wrap gap-x-6 gap-y-1 text-sm">
      <div class="flex gap-1">
        <dt>{{ t('importExport.kinds.create') }}:</dt><dd class="font-semibold">
          {{ counts.create }}
        </dd>
      </div>
      <div class="flex gap-1">
        <dt>{{ t('importExport.kinds.update') }}:</dt><dd class="font-semibold">
          {{ counts.update }}
        </dd>
      </div>
      <div class="flex gap-1">
        <dt>{{ t('importExport.kinds.unchanged') }}:</dt><dd class="font-semibold">
          {{ counts.unchanged }}
        </dd>
      </div>
      <div class="flex gap-1">
        <dt>{{ t('importExport.kinds.error') }}:</dt><dd class="font-semibold text-red-700">
          {{ counts.error }}
        </dd>
      </div>
    </dl>
    <p
      v-if="plan.newCategories.length > 0"
      class="text-sm text-gray-600"
    >
      {{ t('importExport.preview.newCategories', { names: plan.newCategories.map((path) => path.join(' / ')).join(', ') }) }}
    </p>
    <p class="text-sm text-gray-600">
      {{ t('importExport.preview.blankKeeps') }}
    </p>
    <div
      v-if="shown.length > 0"
      class="overflow-x-auto"
    >
      <table class="w-full text-sm">
        <thead class="text-left text-gray-600">
          <tr>
            <th class="py-1 pr-3 font-medium">
              {{ t('importExport.preview.line') }}
            </th>
            <th class="py-1 pr-3 font-medium">
              {{ t('importExport.preview.kind') }}
            </th>
            <th class="py-1 pr-3 font-medium">
              {{ t('importExport.preview.product') }}
            </th>
            <th class="py-1 font-medium">
              {{ t('importExport.preview.detail') }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100">
          <tr
            v-for="row in shown"
            :key="row.line"
          >
            <td class="py-1.5 pr-3 text-gray-600">
              {{ row.line }}
            </td>
            <td
              class="py-1.5 pr-3 font-medium whitespace-nowrap"
              :class="row.tone"
            >
              {{ row.kind }}
            </td>
            <td class="min-w-40 py-1.5 pr-3 wrap-anywhere">
              {{ row.name }}
            </td>
            <td class="min-w-48 py-1.5 wrap-anywhere text-gray-700">
              {{ row.detail }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p
      v-if="hiddenCount > 0"
      class="text-sm text-gray-500"
    >
      {{ t('importExport.preview.more', { count: hiddenCount }) }}
    </p>
  </div>
</template>
