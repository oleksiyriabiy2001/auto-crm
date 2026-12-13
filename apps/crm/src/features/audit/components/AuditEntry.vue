<script setup lang="ts">
import { ArrowRight } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import type { ChangeRow } from '../audit.labels'
import { actionLabel } from '../audit.labels'
import { formatDateTime, formatDay } from '@/shared/utils/format'
import type { AuditLogItem } from '@/shared/services/audit-log.service'

// One audit log entry: what happened to which product (or to the shop's
// settings, a shift or a receipt), who did it and when, and each changed
// field as before → after.
const { item, rows } = defineProps<{
  item: AuditLogItem
  rows: readonly ChangeRow[]
}>()

const { t } = useI18n()

const isSettings = computed(() => item.entry.entity === 'shop_settings')
const action = computed(() => (isSettings.value ? t('audit.settingsUpdate') : actionLabel(item.entry.action)))
const at = computed(() => formatDateTime(item.entry.at))
// A corrected shift or receipt (SHF-6), by its register and when it was.
const subject = computed(() => {
  const { entity } = item.entry
  if (entity === 'shift') {
    return item.shift
      ? t('audit.shift.title', { register: item.shift.registerName, day: formatDay(item.shift.day) })
      : t('audit.shift.unknownShift')
  }
  if (entity === 'receipt') {
    return item.receipt
      ? t('audit.receipt.title', { register: item.receipt.registerName, at: formatDateTime(item.receipt.occurredAt) })
      : t('audit.receipt.unknownReceipt')
  }
  return null
})
const actor = computed(() => item.entry.actorName ?? t('audit.unknownActor'))
</script>

<template>
  <li class="rounded-xl bg-surface p-4 ring-1 ring-line">
    <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span class="font-medium">{{ action }}</span>
      <RouterLink
        v-if="isSettings"
        :to="{ name: 'settings' }"
        class="
          min-w-0 wrap-anywhere text-ink
          hover:text-accent hover:underline
        "
      >
        {{ t('audit.shopSettings') }}
      </RouterLink>
      <span
        v-else-if="subject !== null"
        class="min-w-0 wrap-anywhere"
      >{{ subject }}</span>
      <RouterLink
        v-else-if="item.productId !== null && item.productName !== null"
        :to="{ name: 'product', params: { id: item.productId } }"
        class="
          min-w-0 wrap-anywhere text-ink
          hover:text-accent hover:underline
        "
      >
        {{ item.productName }}
      </RouterLink>
      <span
        v-else
        class="text-ink-subtle"
      >{{ t('audit.unknownProduct') }}</span>
      <time
        :datetime="item.entry.at"
        class="ml-auto text-sm whitespace-nowrap text-ink-subtle"
      >{{ at }}</time>
    </div>
    <p class="text-sm wrap-anywhere text-ink-muted">
      {{ actor }}
    </p>
    <dl
      v-if="rows.length > 0"
      class="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm"
    >
      <template
        v-for="row in rows"
        :key="row.label"
      >
        <dt class="wrap-anywhere text-ink-muted">
          {{ row.label }}
        </dt>
        <dd class="min-w-0 wrap-anywhere whitespace-pre-line">
          <template v-if="row.before !== null">
            <span class="sr-only">{{ t('audit.was') }}</span>
            {{ row.before }}
            <ArrowRight
              :size="14"
              class="inline align-[-2px] text-ink-subtle"
            />
            <span class="sr-only">{{ t('audit.became') }}</span>
          </template>
          {{ row.after }}
        </dd>
      </template>
    </dl>
  </li>
</template>
