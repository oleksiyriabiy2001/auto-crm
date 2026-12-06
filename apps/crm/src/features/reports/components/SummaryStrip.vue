<script setup lang="ts">
// A row of headline figures as one strip, ruled like the report tables below
// it: two cells per row, four once the strip is wide enough (a container
// query, so the open sidebar counts).
defineProps<{ cells: readonly { label: string, value: string }[] }>()
</script>

<template>
  <div class="@container">
    <dl
      class="
        grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line ring-1 ring-line
        @3xl:grid-cols-4
        print:grid-cols-4
      "
    >
      <div
        v-for="cell in cells"
        :key="cell.label"
        class="bg-surface px-4 py-3"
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
