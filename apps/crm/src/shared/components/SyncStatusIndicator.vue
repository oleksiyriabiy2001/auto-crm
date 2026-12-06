<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { formatDateTime } from '@/shared/utils/format'
import { useSyncStore } from '@/shared/stores/sync.store'

// SYN-1: online or offline, unsynced changes, last sync time.
const { t } = useI18n()
const sync = useSyncStore()

const phase = computed(() => {
  switch (sync.status.phase) {
    case 'syncing':
      return { label: t('sync.status.syncing'), dot: 'bg-accent' }
    case 'offline':
      return { label: t('sync.status.offline'), dot: 'bg-ink-subtle' }
    case 'error':
      return { label: t('sync.status.error'), dot: 'bg-warning' }
    case 'signInRequired':
    case 'accessDenied':
      return { label: t('sync.status.stopped'), dot: 'bg-danger' }
    case 'idle':
      return { label: t('sync.status.idle'), dot: 'bg-success' }
  }
})

// What screen readers announce: not every routine sync, only a stop, an
// error, going offline and changes the server refused.
const announcement = computed(() => {
  const parts = sync.status.phase === 'idle' || sync.status.phase === 'syncing' ? [] : [phase.value.label]
  if (sync.status.rejectedCount > 0) parts.push(t('sync.status.rejected', { count: sync.status.rejectedCount }))
  return parts.join('. ')
})
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
    <span
      class="sr-only"
      role="status"
    >{{ announcement }}</span>
    <span class="flex items-center gap-1.5">
      <span
        class="size-2 rounded-full"
        :class="phase.dot"
      />
      {{ phase.label }}
    </span>
    <span
      v-if="sync.status.pendingCount > 0"
      class="font-medium text-warning"
    >
      {{ t('sync.status.pending', { count: sync.status.pendingCount }) }}
    </span>
    <span
      v-if="sync.status.rejectedCount > 0"
      class="font-medium text-danger"
    >
      {{ t('sync.status.rejected', { count: sync.status.rejectedCount }) }}
    </span>
    <span v-if="sync.status.lastSyncedAt">
      {{ t('sync.status.lastSynced', { at: formatDateTime(sync.status.lastSyncedAt) }) }}
    </span>
  </div>
</template>
