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
      max-w-full rounded-lg border border-gray-300 bg-white px-3 py-2
      focus:border-blue-500 focus:outline-none
      aria-invalid:border-red-500
    "
    :aria-invalid="invalid || undefined"
  >
    <slot />
  </select>
</template>
