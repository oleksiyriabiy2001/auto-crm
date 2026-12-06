<script setup lang="ts">
// A text input. Other attributes (type, inputmode, placeholder) pass through.
defineProps<{ invalid?: boolean }>()
const model = defineModel<string>({ required: true })
</script>

<template>
  <input
    v-model="model"
    class="
      rounded-md border border-line-strong bg-surface px-3 py-2 text-ink transition-colors
      duration-150
      focus:border-accent focus:ring-3 focus:ring-accent/20 focus:outline-none
      disabled:bg-surface-muted disabled:text-ink-subtle
      aria-invalid:border-danger
      aria-invalid:focus:ring-danger/20
    "
    :aria-invalid="invalid || undefined"
  >
</template>
