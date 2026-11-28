<script setup lang="ts">
// A visible label around a field, with its error below. The error is inside
// the label, so a screen reader reads it with the field's name.
defineProps<{ label: string, error?: string | null }>()
</script>

<template>
  <label class="block">
    <span class="mb-1 block text-sm font-medium">{{ label }}</span>
    <slot />
    <span
      v-if="error"
      class="mt-1 block text-sm text-red-600"
    >{{ error }}</span>
  </label>
</template>
