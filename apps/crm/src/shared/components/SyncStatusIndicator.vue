<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { useSyncStore } from '@/shared/stores/sync.store'
import { formatDateTime } from '@/shared/utils/format'
import { syncPhaseLabel } from '@/shared/utils/labels'

// SYN-1: online or offline, unsynced changes, last sync time, on the graphite
// sidebar. `full` in the open sidebar; `compact` (a dot and the unsynced
// count, the words as its label) in the icon rail and the phone's top bar, so
// the state stays in view everywhere. SyncAnnouncer speaks for both.
const { variant } = defineProps<{ variant: 'full' | 'compact' }>()

const { t } = useI18n()
const sync = useSyncStore()

const label = computed(() => syncPhaseLabel(sync.status.phase))
const dot = computed(() => {
  switch (sync.status.phase) {
    case 'syncing':
      return 'bg-accent'
    case 'offline':
      return 'bg-rail-muted'
    case 'error':
      return 'bg-warning'
    case 'signInRequired':
    case 'accessDenied':
      return 'bg-danger'
    case 'idle':
      return 'bg-success'
  }
})
const pending = computed(() => (sync.status.pendingCount > 0 ? t('sync.status.pending', { count: sync.status.pendingCount }) : null))
const rejected = computed(() => (sync.status.rejectedCount > 0 ? t('sync.status.rejected', { count: sync.status.rejectedCount }) : null))
const lastSynced = computed(() => (sync.status.lastSyncedAt ? t('sync.status.lastSynced', { at: formatDateTime(sync.status.lastSyncedAt) }) : null))
const compactLabel = computed(() => [label.value, pending.value, rejected.value].filter(Boolean).join('. '))
</script>

<template>
  <div
    v-if="variant === 'compact'"
    class="inline-flex items-center gap-1.5 text-sm font-semibold text-rail-ink-strong"
    :aria-label="compactLabel"
    :title="compactLabel"
    role="img"
  >
    <span
      class="size-2.5 rounded-full"
      :class="dot"
    />
    <span
      v-if="sync.status.pendingCount > 0"
      aria-hidden="true"
    >{{ sync.status.pendingCount }}</span>
  </div>
  <div
    v-else
    class="flex flex-col gap-1 text-sm text-rail-muted"
  >
    <span class="flex items-center gap-2 font-medium text-rail-ink">
      <span
        class="size-2 rounded-full"
        :class="dot"
      />
      {{ label }}
    </span>
    <span
      v-if="pending"
      class="font-medium text-rail-ink-strong"
    >{{ pending }}</span>
    <span
      v-if="rejected"
      class="font-medium text-rail-ink-strong"
    >{{ rejected }}</span>
    <span v-if="lastSynced">{{ lastSynced }}</span>
  </div>
</template>
