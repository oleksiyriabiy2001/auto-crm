<script setup lang="ts">
import { watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'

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
  <div class="min-h-dvh bg-white text-gray-900 antialiased">
    <RouterView />
  </div>
</template>
