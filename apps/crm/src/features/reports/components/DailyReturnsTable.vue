<script setup lang="ts">
import type { DailyReturnLine } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { reportMoney } from '../report-money'
import { formatQuantity } from '@/shared/utils/format'
import { unitLabel } from '@/shared/utils/labels'
import type { ProductView } from '@/shared/services/product.service'

// Goods customers brought back that day, back in stock, at the prices they
// were taken back at. The money given back is in the totals above.
const { lines } = defineProps<{ lines: readonly DailyReturnLine<ProductView>[] }>()

const { t } = useI18n()
const headingId = useId()

const rows = computed(() => lines.map((line) => ({
  id: line.product.id,
  name: line.product.name,
  deleted: line.product.deletedAt !== null,
  quantity: formatQuantity(line.quantity),
  unit: unitLabel(line.product.unit),
  value: reportMoney(line.valueMinor),
})))
</script>

<template>
  <section
    class="space-y-2 rounded-xl bg-surface p-4 ring-1 ring-line"
    :aria-labelledby="headingId"
  >
    <h2
      :id="headingId"
      class="font-semibold"
    >
      {{ t('reports.daily.returned') }} <span class="font-normal text-ink-subtle">{{ t('reports.count', { count: rows.length }) }}</span>
    </h2>
    <table class="w-full text-sm">
      <thead class="text-left text-ink-muted">
        <tr>
          <th class="py-1 pr-4 font-medium">
            {{ t('reports.product') }}
          </th>
          <th class="py-1 pr-4 text-right font-medium">
            {{ t('reports.daily.columns.quantity') }}
          </th>
          <th class="py-1 text-right font-medium">
            {{ t('reports.daily.columns.atPrice') }}
          </th>
        </tr>
      </thead>
      <tbody class="divide-y divide-line-soft">
        <tr
          v-for="row in rows"
          :key="row.id"
        >
          <td class="py-1.5 pr-4">
            <RouterLink
              :to="{ name: 'product', params: { id: row.id } }"
              class="
                wrap-anywhere text-ink
                hover:text-accent hover:underline
              "
            >
              {{ row.name }}
            </RouterLink>
            <span
              v-if="row.deleted"
              class="ml-2 text-xs text-ink-subtle"
            >{{ t('reports.daily.deleted') }}</span>
          </td>
          <td class="py-1.5 pr-4 text-right whitespace-nowrap">
            {{ row.quantity }} <span class="text-xs text-ink-subtle">{{ row.unit }}</span>
          </td>
          <td class="py-1.5 text-right whitespace-nowrap">
            {{ row.value }}
          </td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
