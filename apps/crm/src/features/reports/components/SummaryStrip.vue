<script setup lang="ts">
// A row of headline figures as one strip, ruled like the report tables below
// it: two cells per row, four once the strip is wide enough (a container
// query, so the open sidebar counts). The rules are cell borders, which snap
// to whole pixels; a 1px gap over a coloured background can round away at
// some widths, in print especially. The grid reaches 1px past the strip so the
// outer edges' borders are clipped and only the inner rules show.
defineProps<{ cells: readonly { label: string, value: string }[] }>()
</script>

<template>
  <div class="@container overflow-hidden rounded-xl bg-surface ring-1 ring-line">
    <dl
      class="
        -mr-px -mb-px grid grid-cols-2
        @3xl:grid-cols-4
        print:grid-cols-4
      "
    >
      <div
        v-for="cell in cells"
        :key="cell.label"
        class="border-r border-b border-line px-4 py-3"
      >
        <dt class="text-sm text-ink-muted">
          {{ cell.label }}
        </dt>
        <dd class="mt-0.5 text-lg font-bold tracking-tight">
          {{ cell.value }}
        </dd>
      </div>
    </dl>
  </div>
</template>
