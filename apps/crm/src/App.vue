<script setup lang="ts">
import { RouterView } from 'vue-router'

import ConfirmDialog from '@/shared/components/ConfirmDialog.vue'
import ReceiptSlip from '@/shared/components/ReceiptSlip.vue'

// After moving to another page, focus its heading (or its main area while the
// heading is still loading), so keyboard and screen-reader users start there
// instead of on a link that no longer exists.
const route = useRoute()

watch(() => route.path, () => {
  const target = document.querySelector<HTMLElement>('h1') ?? document.querySelector<HTMLElement>('main')
  if (!target) return
  target.tabIndex = -1
  target.focus()
}, { flush: 'post' })
</script>

<template>
  <div
    class="
      min-h-dvh bg-ground text-ink antialiased
      print:min-h-0 print:bg-surface
      receipt-print:hidden
    "
  >
    <RouterView />
    <ConfirmDialog />
  </div>
  <ReceiptSlip />
</template>
