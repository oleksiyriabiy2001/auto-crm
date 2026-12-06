<script setup lang="ts">
import { CircleAlert } from '@lucide/vue'
</script>

<template>
  <!-- An error the user should notice now; announced by screen readers. The
       icon is decorative (Lucide hides it from them). -->
  <p
    class="flex items-start gap-2 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger"
    role="alert"
  >
    <CircleAlert
      :size="16"
      class="mt-0.5 shrink-0"
    />
    <span><slot /></span>
  </p>
</template>
