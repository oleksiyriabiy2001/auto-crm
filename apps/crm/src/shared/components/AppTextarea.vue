<script setup lang="ts">
// A multi-line text input, styled like AppInput.
defineProps<{ invalid?: boolean }>()
const model = defineModel<string>({ required: true })
</script>

<template>
  <textarea
    v-model="model"
    class="
      rounded-lg border border-gray-300 bg-white px-3 py-2
      focus:border-blue-500 focus:outline-none
      aria-invalid:border-red-500
    "
    :aria-invalid="invalid || undefined"
  />
</template>
