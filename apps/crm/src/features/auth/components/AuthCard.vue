<script setup lang="ts">
defineProps<{ title: string }>()
</script>

<template>
  <main class="flex min-h-dvh items-center justify-center bg-ground p-4">
    <div class="w-full max-w-sm rounded-xl bg-surface p-6 shadow-sm ring-1 ring-line">
      <h1 class="mb-6 text-xl font-semibold">
        {{ title }}
      </h1>
      <slot />
    </div>
  </main>
</template>
