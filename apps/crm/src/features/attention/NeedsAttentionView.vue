<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import { operationLabel, reasonLabel } from './attention.labels'
import AppButton from '@/shared/components/AppButton.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useConfirm } from '@/shared/composables/useConfirm'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { formatDateTime, formatQuantity } from '@/shared/utils/format'
import { movementTypeLabel, serviceErrorMessage } from '@/shared/utils/labels'
import type { AttentionItem } from '@/shared/services/outbox.service'
import { outboxService } from '@/shared/services/outbox.service'

// SYN-2: changes the server refused, with retry and discard. A refused change
// is not shown anywhere else, so this is where the user decides about it.
const { t } = useI18n()
const confirm = useConfirm()

const items = useLiveQuery(() => outboxService.listRejected())
const error = ref<string | null>(null)
const busy = ref(false)
const shownError = computed(() => error.value ?? (items.error.value ? serviceErrorMessage(items.error.value) : null))

const run = async (action: () => Promise<unknown>) => {
  error.value = null
  busy.value = true
  try {
    await action()
  } catch (e) {
    error.value = serviceErrorMessage(e)
  } finally {
    busy.value = false
  }
}

const retry = (id: Id) => run(() => outboxService.retry(id))

const discard = async (id: Id) => {
  const confirmed = await confirm({ message: t('attention.confirmDiscard'), confirmLabel: t('attention.discard'), destructive: true })
  if (confirmed) await run(() => outboxService.discard(id))
}

// The movement itself for stock changes, e.g. "Продаж −2".
const movement = (item: AttentionItem): string | null => {
  const { operation } = item
  if (operation.type !== 'stock.move') return null
  const { type, quantityDelta } = operation.payload
  return `${movementTypeLabel(type)} ${quantityDelta > 0 ? '+' : ''}${formatQuantity(quantityDelta)}`
}

const rows = computed(() => (items.data.value ?? []).map((item) => ({
  id: item.operation.id,
  operation: operationLabel(item.operation.type),
  name: item.name,
  barcode: item.barcode,
  movement: movement(item),
  at: formatDateTime(item.operation.clientTimestamp),
  reason: reasonLabel(item.reason),
})))
</script>

<template>
  <section class="max-w-3xl space-y-4">
    <h1 class="text-2xl font-bold tracking-tight">
      {{ t('attention.title') }}
    </h1>
    <p class="text-sm text-ink-muted">
      {{ t('attention.hint') }}
    </p>

    <ErrorAlert v-if="shownError">
      {{ shownError }}
    </ErrorAlert>

    <p
      v-if="items.data.value?.length === 0"
      class="rounded-lg bg-surface p-6 text-center text-ink-subtle ring-1 ring-line"
    >
      {{ t('attention.empty') }}
    </p>
    <ul
      v-else
      class="space-y-2"
    >
      <li
        v-for="row in rows"
        :key="row.id"
        class="rounded-xl bg-surface p-4 ring-1 ring-line"
      >
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span class="font-medium">{{ row.operation }}</span>
          <span
            v-if="row.name"
            class="min-w-0 wrap-anywhere"
          >{{ row.name }}</span>
          <span
            v-if="row.barcode"
            class="min-w-0 text-sm tracking-wide wrap-anywhere"
          >{{ row.barcode }}</span>
          <span
            v-if="row.movement"
            class="text-sm"
          >{{ row.movement }}</span>
          <span class="ml-auto text-sm text-ink-subtle">{{ row.at }}</span>
        </div>
        <p class="mt-1 text-sm text-danger">
          {{ row.reason }}
        </p>
        <div class="mt-3 flex gap-2">
          <AppButton
            variant="secondary"
            size="sm"
            :disabled="busy"
            @click="retry(row.id)"
          >
            {{ t('attention.retry') }}
          </AppButton>
          <AppButton
            variant="danger"
            size="sm"
            :disabled="busy"
            @click="discard(row.id)"
          >
            {{ t('attention.discard') }}
          </AppButton>
        </div>
      </li>
    </ul>
  </section>
</template>
