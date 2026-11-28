<script setup lang="ts">
// A text input. Other attributes (type, inputmode, placeholder) pass through.
defineProps<{ invalid?: boolean }>()
const model = defineModel<string>({ required: true })
</script>

<template>
  <input
    v-model="model"
    class="
      rounded-lg border border-gray-300 bg-white px-3 py-2
      focus:border-blue-500 focus:outline-none
      aria-invalid:border-red-500
    "
    :aria-invalid="invalid || undefined"
  >
</template>
