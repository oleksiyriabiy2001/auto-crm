<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'

import { columnPath, niceTicks } from '../chart-geometry'
import { formatPeriod, formatQuantity } from '@/shared/format'

// Received against sold or consumed per period, as paired columns (dataviz:
// <= 24px columns, 4px rounded data end, 2px gap, 1px solid gridlines, legend
// for two series, hover/focus tooltip, and a table view: series 2 is below
// 3:1 contrast, and the table is also what screen readers use).
const { periods, bucket } = defineProps<{
  periods: readonly { start: string, received: number, outgoing: number }[]
  bucket: 'week' | 'month'
}>()

const { t } = useI18n()

const COLUMN = 20
const GAP = 2
const GROUP = 56
const HEIGHT = 200
const TOP = 12
const LEFT = 48
const BOTTOM = 28

const ticks = computed(() => niceTicks(Math.max(0, ...periods.flatMap((period) => [period.received, period.outgoing]))))
const scaleMax = computed(() => ticks.value.at(-1) ?? 1)
const width = computed(() => LEFT + periods.length * GROUP + 8)
const y = (value: number): number => TOP + HEIGHT - (value / scaleMax.value) * HEIGHT

const groups = computed(() => periods.map((period, index) => {
  const x = LEFT + index * GROUP + (GROUP - (2 * COLUMN + GAP)) / 2
  const label = formatPeriod(period.start, bucket)
  return {
    period,
    label,
    x: LEFT + index * GROUP,
    received: columnPath(x, y(period.received), COLUMN, TOP + HEIGHT - y(period.received), 4),
    outgoing: columnPath(x + COLUMN + GAP, y(period.outgoing), COLUMN, TOP + HEIGHT - y(period.outgoing), 4),
    summary: t('reports.chart.summary', { period: label, received: formatQuantity(period.received), outgoing: formatQuantity(period.outgoing) }),
  }
}))

const active = shallowRef<number | null>(null)
const activeGroup = computed(() => (active.value === null ? null : groups.value[active.value] ?? null))
const tooltipStyle = computed(() => (activeGroup.value ? { left: `${String(Math.min(activeGroup.value.x + GROUP, width.value - 160))}px` } : {}))
</script>

<template>
  <figure class="space-y-3 rounded-xl bg-white p-4 ring-1 ring-gray-200">
    <figcaption class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      <span class="font-medium">{{ t('reports.chart.title') }}</span>
      <span class="flex items-center gap-1.5 text-gray-700">
        <span class="size-3 rounded-sm bg-series-1" />{{ t('reports.chart.received') }}
      </span>
      <span class="flex items-center gap-1.5 text-gray-700">
        <span class="size-3 rounded-sm bg-series-2" />{{ t('reports.chart.outgoing') }}
      </span>
    </figcaption>

    <div class="relative overflow-x-auto">
      <svg
        :width="width"
        :height="TOP + HEIGHT + BOTTOM"
        aria-hidden="true"
        class="block"
      >
        <g
          v-for="tick in ticks"
          :key="tick"
        >
          <line
            :x1="LEFT"
            :x2="width"
            :y1="y(tick)"
            :y2="y(tick)"
            class="stroke-gray-200"
            stroke-width="1"
          />
          <text
            :x="LEFT - 6"
            :y="y(tick) + 4"
            text-anchor="end"
            class="fill-gray-600 text-xs"
          >{{ formatQuantity(tick) }}</text>
        </g>
        <g
          v-for="(group, index) in groups"
          :key="group.period.start"
        >
          <path
            :d="group.received"
            class="fill-series-1"
          />
          <path
            :d="group.outgoing"
            class="fill-series-2"
          />
          <text
            :x="group.x + GROUP / 2"
            :y="TOP + HEIGHT + 18"
            text-anchor="middle"
            class="fill-gray-600 text-xs"
          >{{ group.label }}</text>
          <rect
            :x="group.x"
            :y="TOP"
            :width="GROUP"
            :height="HEIGHT"
            fill="transparent"
            @mouseenter="active = index"
            @mouseleave="active = null"
          />
        </g>
      </svg>
      <div
        v-if="activeGroup"
        class="
          pointer-events-none absolute top-2 rounded-lg bg-gray-900 px-3 py-2 text-xs text-white
          shadow-sm
        "
        :style="tooltipStyle"
      >
        {{ activeGroup.summary }}
      </div>
    </div>

    <details>
      <summary class="cursor-pointer text-sm text-blue-600">
        {{ t('reports.chart.showTable') }}
      </summary>
      <table class="mt-2 w-full text-sm">
        <thead class="text-left text-gray-600">
          <tr>
            <th class="py-1 pr-4 font-medium">
              {{ t('reports.chart.period') }}
            </th>
            <th class="py-1 pr-4 text-right font-medium">
              {{ t('reports.chart.received') }}
            </th>
            <th class="py-1 text-right font-medium">
              {{ t('reports.chart.outgoing') }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100">
          <tr
            v-for="group in groups"
            :key="group.period.start"
          >
            <td class="py-1 pr-4">
              {{ group.label }}
            </td>
            <td class="py-1 pr-4 text-right">
              {{ formatQuantity(group.period.received) }}
            </td>
            <td class="py-1 text-right">
              {{ formatQuantity(group.period.outgoing) }}
            </td>
          </tr>
        </tbody>
      </table>
    </details>
  </figure>
</template>
