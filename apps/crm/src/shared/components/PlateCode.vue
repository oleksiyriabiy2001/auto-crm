<script setup lang="ts">
// A product code (SKU) framed like a number plate: the visual world's
// signature (.impeccable/surfaces/src.md). Readable at a glance in a dense
// list, and never broken across lines. `lg`: the scanned product on the scan
// screen, read at arm's length.
const { size = 'md' } = defineProps<{ code: string, size?: 'lg' | 'md' }>()
</script>

<template>
  <span
    class="inline-block bg-surface font-semibold tracking-[0.08em] whitespace-nowrap text-ink"
    :class="size === 'lg'
      ? 'rounded-[5px] border-2 border-ink px-2.5 py-1 text-xl/none'
      : 'rounded-[3px] border-[1.5px] border-ink px-1.5 py-0.5 text-xs/none'"
  >{{ code }}</span>
</template>
