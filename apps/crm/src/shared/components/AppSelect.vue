<script setup lang="ts" generic="T">
// A select; the options are its slot. max-w-full keeps long option text
// (category paths) from widening the page on a phone.
defineProps<{ invalid?: boolean }>()
const model = defineModel<T>({ required: true })
</script>

<template>
  <select
    v-model="model"
    class="
      max-w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-ink
      transition-colors duration-150
      focus:border-accent focus:ring-3 focus:ring-accent/20 focus:outline-none
      disabled:bg-surface-muted disabled:text-ink-subtle
      aria-invalid:border-danger
      aria-invalid:focus:ring-danger/20
    "
    :aria-invalid="invalid || undefined"
  >
    <slot />
  </select>
</template>
