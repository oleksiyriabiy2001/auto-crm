<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

// One report as a list of products, each with what makes it appear (its
// stock, how much it sold, when it last sold). Stock follows the product
// list's colours: amber for low or none, red below zero. The `controls` slot
// holds a setting of this report, beside its title.
const { title, hint = '', rows, valueLabel } = defineProps<{
  title: string
  hint?: string
  valueLabel: string
  rows: readonly { id: Id, name: string, value: string, tone?: 'low' | 'negative' }[]
}>()
defineSlots<{ controls?: () => unknown }>()

const toneClass = (tone: 'low' | 'negative' | undefined): string => {
  switch (tone) {
    case 'negative':
      return 'font-medium text-danger'
    case 'low':
      return 'font-medium text-warning'
    case undefined:
      return ''
  }
}

const { t } = useI18n()
const headingId = useId()
</script>

<template>
  <section
    class="space-y-2 rounded-xl bg-surface p-4 ring-1 ring-line"
    :aria-labelledby="headingId"
  >
    <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h2
        :id="headingId"
        class="font-semibold"
      >
        {{ title }} <span class="font-normal text-ink-subtle">{{ t('reports.count', { count: rows.length }) }}</span>
      </h2>
      <slot name="controls" />
    </div>
    <p
      v-if="hint"
      class="text-sm text-ink-muted"
    >
      {{ hint }}
    </p>
    <p
      v-if="rows.length === 0"
      class="text-sm text-ink-subtle"
    >
      {{ t('reports.none') }}
    </p>
    <table
      v-else
      class="w-full text-sm"
    >
      <thead class="text-left text-ink-muted">
        <tr>
          <th class="py-1 pr-4 font-medium">
            {{ t('reports.product') }}
          </th>
          <th class="py-1 text-right font-medium">
            {{ valueLabel }}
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
          </td>
          <td
            class="py-1.5 text-right whitespace-nowrap"
            :class="toneClass(row.tone)"
          >
            {{ row.value }}
          </td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
