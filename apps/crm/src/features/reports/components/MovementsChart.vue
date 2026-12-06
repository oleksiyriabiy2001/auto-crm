<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { columnPath, niceTicks } from '../chart-geometry'
import { periodSpan } from '../chart-periods'
import { formatPeriod, formatQuantity, formatShortDay } from '@/shared/utils/format'

// Received against sold or consumed per period, as paired columns (dataviz:
// <= 24px columns, 4px rounded data end, 2px gap, 1px solid gridlines, legend
// for two series, hover/focus tooltip, and a table view: series 2 is below
// 3:1 contrast, and the table is also what screen readers use). Periods
// share the panel's width and scroll sideways only below MIN_GROUP each.
const { periods, bucket, range } = defineProps<{
  periods: readonly { start: string, received: number, outgoing: number }[]
  bucket: 'week' | 'month'
  range: { from: string, to: string }
}>()

const { t } = useI18n()

const COLUMN = 20
const GAP = 2
const MIN_GROUP = 56
const HEIGHT = 200
const TOP = 12
const LEFT = 48
const BOTTOM = 28

const ticks = computed(() => niceTicks(Math.max(0, ...periods.flatMap((period) => [period.received, period.outgoing]))))
const scaleMax = computed(() => ticks.value.at(-1) ?? 1)
const RIGHT = 8

// The panel's width, so the chart fills it.
const frame = useTemplateRef<HTMLDivElement>('chart-frame')
const frameWidth = ref(0)
let resizeObserver: ResizeObserver | undefined
onMounted(() => {
  resizeObserver = new ResizeObserver(([entry]) => {
    frameWidth.value = entry?.contentRect.width ?? 0
  })
  if (frame.value) resizeObserver.observe(frame.value)
})
onBeforeUnmount(() => resizeObserver?.disconnect())

const groupWidth = computed(() => Math.max(MIN_GROUP, (frameWidth.value - LEFT - RIGHT) / Math.max(1, periods.length)))
const width = computed(() => LEFT + periods.length * groupWidth.value + RIGHT)
const hasMovement = computed(() => periods.some((period) => period.received !== 0 || period.outgoing !== 0))
const y = (value: number): number => TOP + HEIGHT - (value / scaleMax.value) * HEIGHT

const groups = computed(() => periods.map((period, index) => {
  const left = LEFT + index * groupWidth.value
  const x = left + (groupWidth.value - (2 * COLUMN + GAP)) / 2
  // A week reads by the days it covers in the range ("01.12–06.12"); its axis
  // label is the first of them. A month reads by its name.
  const { first, last } = periodSpan(period.start, bucket, range)
  const label = bucket === 'week' ? formatShortDay(first) : formatPeriod(period.start, bucket)
  let span = label
  if (bucket === 'week') span = first === last ? formatShortDay(first) : `${formatShortDay(first)}–${formatShortDay(last)}`
  return {
    period,
    label,
    span,
    x: left,
    received: columnPath(x, y(period.received), COLUMN, TOP + HEIGHT - y(period.received), 4),
    outgoing: columnPath(x + COLUMN + GAP, y(period.outgoing), COLUMN, TOP + HEIGHT - y(period.outgoing), 4),
    summary: t('reports.chart.summary', { period: span, received: formatQuantity(period.received), outgoing: formatQuantity(period.outgoing) }),
  }
}))

const active = ref<number | null>(null)
const activeGroup = computed(() => (active.value === null ? null : groups.value[active.value] ?? null))
// The tooltip opens towards the middle of the chart, so it never leaves the
// panel: from a column's left edge in the left half, ending at its right edge
// in the right half.
const tooltipStyle = computed(() => {
  if (!activeGroup.value) return {}
  const { x } = activeGroup.value
  return x + groupWidth.value / 2 < width.value / 2
    ? { left: `${String(x)}px` }
    : { left: `${String(x + groupWidth.value)}px`, transform: 'translateX(-100%)' }
})
</script>

<template>
  <figure class="space-y-3 rounded-xl bg-surface p-4 ring-1 ring-line">
    <figcaption class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      <span class="font-medium">{{ t('reports.chart.title') }}</span>
      <span class="flex items-center gap-1.5 text-ink-muted">
        <span class="size-3 rounded-sm bg-series-1" />{{ t('reports.chart.received') }}
      </span>
      <span class="flex items-center gap-1.5 text-ink-muted">
        <span class="size-3 rounded-sm bg-series-2" />{{ t('reports.chart.outgoing') }}
      </span>
    </figcaption>

    <p
      v-if="!hasMovement"
      class="rounded-lg bg-surface-muted px-4 py-8 text-center text-sm text-ink-subtle"
    >
      {{ t('reports.chart.empty') }}
    </p>
    <div
      v-show="hasMovement"
      ref="chart-frame"
      class="relative overflow-x-auto"
    >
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
            class="stroke-line"
            stroke-width="1"
          />
          <text
            :x="LEFT - 6"
            :y="y(tick) + 4"
            text-anchor="end"
            class="fill-ink-muted text-xs"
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
            :x="group.x + groupWidth / 2"
            :y="TOP + HEIGHT + 18"
            text-anchor="middle"
            class="fill-ink-muted text-xs"
          >{{ group.label }}</text>
          <rect
            :x="group.x"
            :y="TOP"
            :width="groupWidth"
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
          pointer-events-none absolute top-2 w-max max-w-xs rounded-lg bg-ink px-3 py-2 text-xs
          text-surface shadow-sm
        "
        :style="tooltipStyle"
      >
        {{ activeGroup.summary }}
      </div>
    </div>

    <details v-if="hasMovement">
      <summary class="cursor-pointer text-sm text-accent">
        {{ t('reports.chart.showTable') }}
      </summary>
      <table class="mt-2 w-full text-sm">
        <thead class="text-left text-ink-muted">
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
        <tbody class="divide-y divide-line-soft">
          <tr
            v-for="group in groups"
            :key="group.period.start"
          >
            <td class="py-1 pr-4">
              {{ group.span }}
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
