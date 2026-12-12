<script setup lang="ts">
import { CircleAlert, CircleCheck, TriangleAlert } from '@lucide/vue'

import { useNotice } from '@/shared/composables/useNotice'

// The app-wide toast (useNotice): a scan's result (SCN-6) or a result the user
// cannot see in place, floating at the bottom (right on desk, centred on
// phones). One at a time: a new notice replaces the last. The status region
// stays in the page while empty, so every notice is announced, without
// taking focus. Taps pass through it to whatever it covers: it has no actions. White text on every kind (each ≥ 6:1).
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
    class="
      pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-center
      md:inset-x-auto md:right-6 md:bottom-6
      print:hidden
    "
  >
    <Transition
      enter-active-class="
        transition duration-150 ease-out
        motion-reduce:transition-none
      "
      enter-from-class="translate-y-2 opacity-0"
      leave-active-class="
        transition duration-150 ease-in
        motion-reduce:transition-none
      "
      leave-to-class="opacity-0"
    >
      <p
        v-if="current && look"
        class="
          flex max-w-md items-center gap-2 rounded-lg px-4 py-3 text-sm font-medium wrap-anywhere
          text-surface shadow-lg
        "
        :class="look.colour"
      >
        <component
          :is="look.icon"
          :size="16"
          class="shrink-0"
        />
        {{ current.message }}
      </p>
    </Transition>
  </div>
</template>
