<script setup lang="ts">

import { useScanFeedback } from '@/shared/composables/useScanFeedback'

// The coloured line under the header after each scan (SCN-6).
const { current } = useScanFeedback()

const colorClass = computed(() => {
  switch (current.value?.kind) {
    case 'found':
      return 'bg-success text-surface'
    case 'unknown':
      return 'bg-warning text-ink'
    case 'error':
      return 'bg-danger text-surface'
    case undefined:
      return ''
  }
})
</script>

<template>
  <div
    role="status"
    :class="current ? colorClass : 'sr-only'"
  >
    <p
      v-if="current"
      class="mx-auto max-w-6xl px-4 py-2 text-sm font-medium wrap-anywhere"
    >
      {{ current.message }}
    </p>
  </div>
</template>
