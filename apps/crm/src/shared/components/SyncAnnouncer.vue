<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { useSyncStore } from '@/shared/stores/sync.store'
import { syncPhaseLabel } from '@/shared/utils/labels'

// What screen readers announce about syncing, once per page: not every
// routine sync, only a stop, an error, going offline and changes the server
// refused. The visible indicator (SyncStatusIndicator) can appear twice.
const { t } = useI18n()
const sync = useSyncStore()

const announcement = computed(() => {
  const { phase, rejectedCount } = sync.status
  const parts = phase === 'idle' || phase === 'syncing' ? [] : [syncPhaseLabel(phase)]
  if (rejectedCount > 0) parts.push(t('sync.status.rejected', { count: rejectedCount }))
  return parts.join('. ')
})
</script>

<template>
  <span
    class="sr-only"
    role="status"
  >{{ announcement }}</span>
</template>
