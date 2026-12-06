<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import type { ChangeRow } from '../audit.labels'
import { actionLabel } from '../audit.labels'
import { formatDateTime } from '@/shared/utils/format'
import type { AuditLogItem } from '@/shared/services/audit-log.service'

// One audit log entry: what happened to which product, who did it and when,
// and each changed field as before → after.
const { item, rows } = defineProps<{
  item: AuditLogItem
  rows: readonly ChangeRow[]
}>()

const { t } = useI18n()

const action = computed(() => actionLabel(item.entry.action))
const at = computed(() => formatDateTime(item.entry.at))
const actor = computed(() => item.entry.actorName ?? t('audit.unknownActor'))
</script>

<template>
  <li class="rounded-xl bg-white p-4 ring-1 ring-gray-200">
    <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span class="font-medium">{{ action }}</span>
      <RouterLink
        v-if="item.productName !== null"
        :to="{ name: 'product', params: { id: item.productId } }"
        class="
          min-w-0 wrap-anywhere text-blue-700
          hover:underline
        "
      >
        {{ item.productName }}
      </RouterLink>
      <span
        v-else
        class="text-gray-500"
      >{{ t('audit.unknownProduct') }}</span>
      <time
        :datetime="item.entry.at"
        class="ml-auto text-sm whitespace-nowrap text-gray-500"
      >{{ at }}</time>
    </div>
    <p class="text-sm wrap-anywhere text-gray-600">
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
        <dt class="wrap-anywhere text-gray-600">
          {{ row.label }}
        </dt>
        <dd class="min-w-0 wrap-anywhere whitespace-pre-line">
          <template v-if="row.before !== null">
            <span class="sr-only">{{ t('audit.was') }}</span>
            {{ row.before }}
            <span aria-hidden="true">{{ t('audit.arrow') }}</span>
            <span class="sr-only">{{ t('audit.became') }}</span>
          </template>
          {{ row.after }}
        </dd>
      </template>
    </dl>
  </li>
</template>
