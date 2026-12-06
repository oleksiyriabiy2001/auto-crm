<script setup lang="ts">
import { CircleAlert, CircleCheck, TriangleAlert } from '@lucide/vue'

import { useNotice } from '@/shared/composables/useNotice'

// The app-wide notice line at the top of the work area (useNotice): a scan's
// result (SCN-6) or a result the user cannot see in place. Announced as a
// status, so it never takes focus. White text on every kind (each ≥ 6:1).
const { current } = useNotice()

const look = computed(() => {
  switch (current.value?.kind) {
    case 'success':
      return { colour: 'bg-success', icon: CircleCheck }
    case 'warning':
      return { colour: 'bg-warning', icon: TriangleAlert }
    case 'error':
      return { colour: 'bg-danger', icon: CircleAlert }
    case undefined:
      return null
  }
})
</script>

<template>
  <div
    role="status"
    :class="look ? `
      ${look.colour}
      text-surface
    ` : 'sr-only'"
  >
    <p
      v-if="current && look"
      class="
        flex items-center gap-2 px-4 py-2 text-sm font-medium wrap-anywhere
        md:px-8
      "
    >
      <component
        :is="look.icon"
        :size="16"
        class="shrink-0"
      />
      {{ current.message }}
    </p>
  </div>
</template>
