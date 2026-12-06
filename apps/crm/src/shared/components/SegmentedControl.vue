<script setup lang="ts" generic="T extends string | boolean">
// One choice out of a few, shown side by side; the selected one in the accent
// tint, never filled (the filled blue is kept for the page's primary action).
// lg: large targets for one-handed phone use, two per row on phones.
const { size = 'md' } = defineProps<{
  options: { value: T, label: string }[]
  label: string
  size?: 'lg' | 'md'
}>()
const model = defineModel<T>({ required: true })
</script>

<template>
  <div
    class="rounded-md border border-line bg-surface"
    :class="size === 'lg' ? `
      grid grid-cols-2 gap-1 p-1
      sm:inline-flex
    ` : 'inline-flex p-0.5 text-sm'"
    role="group"
    :aria-label="label"
  >
    <button
      v-for="option in options"
      :key="String(option.value)"
      type="button"
      class="rounded-sm font-medium transition-colors duration-150"
      :class="[
        size === 'lg' ? 'min-h-11 px-4' : 'px-3 py-1',
        model === option.value ? 'bg-accent-tint text-accent' : `
          text-ink-muted
          hover:text-ink
        `,
      ]"
      :aria-pressed="model === option.value"
      @click="model = option.value"
    >
      {{ option.label }}
    </button>
  </div>
</template>
