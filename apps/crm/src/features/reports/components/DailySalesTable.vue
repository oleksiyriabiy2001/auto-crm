<script setup lang="ts">
import type { DailySalesLine } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { reportMoney } from '../report-money'
import PlateCode from '@/shared/components/PlateCode.vue'
import { formatQuantity } from '@/shared/utils/format'
import { unitLabel } from '@/shared/utils/labels'
import type { ProductView } from '@/shared/services/product.service'

// The day's sales, one row per product and price, with the day's totals. A
// product deleted since keeps its row, marked. Wider than a phone, so it
// scrolls sideways there; the name keeps a readable width instead of
// breaking letter by letter, and the code column gives way on phones so the
// amounts come into view. On paper it can't scroll, so it tightens to fit A4.
const { lines, totals } = defineProps<{
  lines: readonly DailySalesLine<ProductView>[]
  totals: { revenueMinor: number, discountMinor: number, refundMinor: number, returnedCostMinor: number, costMinor: number, marginMinor: number }
}>()

const { t } = useI18n()

const rows = computed(() => lines.map((line) => ({
  key: `${line.product.id}|${String(line.unitPriceMinor)}`,
  id: line.product.id,
  name: line.product.name,
  sku: line.product.sku,
  deleted: line.product.deletedAt !== null,
  quantity: formatQuantity(line.quantity),
  unit: unitLabel(line.product.unit),
  price: reportMoney(line.unitPriceMinor),
  revenue: reportMoney(line.revenueMinor),
  cost: reportMoney(line.costMinor),
  margin: reportMoney(line.marginMinor),
  // A sale below cost: red, like stock below zero.
  loss: line.marginMinor !== null && line.marginMinor < 0,
})))
</script>

<template>
  <div
    class="
      overflow-x-auto rounded-xl bg-surface ring-1 ring-line
      print:overflow-hidden
    "
  >
    <table
      class="
        w-full min-w-160 text-sm
        sm:min-w-176
        print:min-w-0 print:text-xs
        print:[&_td]:min-w-0 print:[&_td]:px-2 print:[&_td]:py-1
        print:[&_th]:px-2
      "
    >
      <thead class="bg-surface-muted text-left text-xs text-accent">
        <tr>
          <th
            class="
              hidden px-4 py-2.5 font-semibold
              sm:table-cell
            "
          >
            {{ t('reports.daily.columns.sku') }}
          </th>
          <th class="px-4 py-2.5 font-semibold">
            {{ t('reports.product') }}
          </th>
          <th class="px-4 py-2.5 text-right font-semibold">
            {{ t('reports.daily.columns.quantity') }}
          </th>
          <th class="px-4 py-2.5 text-right font-semibold">
            {{ t('reports.daily.columns.price') }}
          </th>
          <th class="px-4 py-2.5 text-right font-semibold">
            {{ t('reports.daily.columns.revenue') }}
          </th>
          <th class="px-4 py-2.5 text-right font-semibold">
            {{ t('reports.daily.columns.cost') }}
          </th>
          <th class="px-4 py-2.5 text-right font-semibold">
            {{ t('reports.daily.columns.margin') }}
          </th>
        </tr>
      </thead>
      <tbody class="divide-y divide-line-soft">
        <tr
          v-for="row in rows"
          :key="row.key"
        >
          <td
            class="
              hidden w-px px-4 py-2
              sm:table-cell
            "
          >
            <PlateCode
              v-if="row.sku"
              :code="row.sku"
            />
            <span
              v-else
              class="text-ink-subtle"
            >—</span>
          </td>
          <td class="min-w-56 px-4 py-2">
            <RouterLink
              :to="{ name: 'product', params: { id: row.id } }"
              class="
                font-medium wrap-anywhere text-ink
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
          <td class="px-4 py-2 text-right whitespace-nowrap">
            <span class="font-semibold">{{ row.quantity }}</span>
            <span class="ml-1 text-xs text-ink-subtle">{{ row.unit }}</span>
          </td>
          <td class="px-4 py-2 text-right whitespace-nowrap">
            {{ row.price }}
          </td>
          <td class="px-4 py-2 text-right font-semibold whitespace-nowrap">
            {{ row.revenue }}
          </td>
          <td class="px-4 py-2 text-right whitespace-nowrap text-ink-muted">
            {{ row.cost }}
          </td>
          <td
            class="px-4 py-2 text-right whitespace-nowrap"
            :class="row.loss && 'font-medium text-danger'"
          >
            {{ row.margin }}
          </td>
        </tr>
      </tbody>
      <tfoot
        class="
          border-t border-line font-semibold
          print:table-row-group
        "
      >
        <!-- Discounts are off whole receipts, so they are a row of their own:
             the lines, less this row, make the total. -->
        <tr
          v-if="totals.discountMinor > 0"
          class="font-normal"
        >
          <th
            scope="row"
            colspan="4"
            class="
              hidden px-4 py-2.5 text-left font-normal
              sm:table-cell
            "
          >
            {{ t('reports.daily.discountsRow') }}
          </th>
          <th
            scope="row"
            colspan="3"
            class="
              px-4 py-2.5 text-left font-normal
              sm:hidden
            "
          >
            {{ t('reports.daily.discountsRow') }}
          </th>
          <td class="px-4 py-2.5 text-right whitespace-nowrap">
            {{ reportMoney(-totals.discountMinor) }}
          </td>
          <td />
          <td class="px-4 py-2.5 text-right whitespace-nowrap">
            {{ reportMoney(-totals.discountMinor) }}
          </td>
        </tr>
        <!-- Money given back for returned goods; their cost goes back on the
             margin, since they are in stock again. -->
        <tr
          v-if="totals.refundMinor > 0"
          class="font-normal"
        >
          <th
            scope="row"
            colspan="4"
            class="
              hidden px-4 py-2.5 text-left font-normal
              sm:table-cell
            "
          >
            {{ t('reports.daily.refundsRow') }}
          </th>
          <th
            scope="row"
            colspan="3"
            class="
              px-4 py-2.5 text-left font-normal
              sm:hidden
            "
          >
            {{ t('reports.daily.refundsRow') }}
          </th>
          <td class="px-4 py-2.5 text-right whitespace-nowrap">
            {{ reportMoney(-totals.refundMinor) }}
          </td>
          <td />
          <td class="px-4 py-2.5 text-right whitespace-nowrap">
            {{ reportMoney(totals.returnedCostMinor - totals.refundMinor) }}
          </td>
        </tr>
        <tr>
          <th
            scope="row"
            colspan="4"
            class="
              hidden px-4 py-2.5 text-left
              sm:table-cell
            "
          >
            {{ t('reports.daily.total') }}
          </th>
          <th
            scope="row"
            colspan="3"
            class="
              px-4 py-2.5 text-left
              sm:hidden
            "
          >
            {{ t('reports.daily.total') }}
          </th>
          <td class="px-4 py-2.5 text-right whitespace-nowrap">
            {{ reportMoney(totals.revenueMinor) }}
          </td>
          <td class="px-4 py-2.5 text-right whitespace-nowrap text-ink-muted">
            {{ reportMoney(totals.costMinor) }}
          </td>
          <td
            class="px-4 py-2.5 text-right whitespace-nowrap"
            :class="totals.marginMinor < 0 && 'text-danger'"
          >
            {{ reportMoney(totals.marginMinor) }}
          </td>
        </tr>
      </tfoot>
    </table>
  </div>
</template>
