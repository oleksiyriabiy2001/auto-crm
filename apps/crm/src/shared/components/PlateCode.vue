<script setup lang="ts">
// A product code (SKU) framed like a number plate: the visual world's
// signature (.impeccable/surfaces/src.md). Readable at a glance in a dense
// list, and never broken across lines.
defineProps<{ code: string }>()
</script>

<template>
  <span
    class="
      inline-block rounded-[3px] border-[1.5px] border-ink bg-surface px-1.5 py-0.5 text-xs/none
      font-semibold tracking-[0.08em] whitespace-nowrap text-ink
    "
  >{{ code }}</span>
</template>
