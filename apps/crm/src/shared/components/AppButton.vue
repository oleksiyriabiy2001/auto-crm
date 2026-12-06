<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import { RouterLink } from 'vue-router'

// The app's buttons. With `to` it is a link that looks like a button. Width
// and layout come from the caller's class.
const { variant = 'primary', size = 'md', type = 'button', to = null } = defineProps<{
  // rail: on the graphite sidebar and the phone's top bar.
  variant?: 'primary' | 'secondary' | 'danger' | 'link' | 'dangerLink' | 'rail'
  // lg: a large target for one-handed phone use (the scan screen). icon: a
  // square for an icon alone, as tall as a field beside it; it needs an
  // aria-label.
  size?: 'lg' | 'md' | 'sm' | 'icon'
  type?: 'button' | 'submit'
  to?: RouteLocationRaw | null
}>()

// Icons sit beside the text (an icon in the slot gets the gap). A disabled
// button stays readable but stops responding.
const base = 'inline-flex items-center justify-center gap-2 transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-55'

const classes = computed(() => {
  const boxed = {
    lg: 'rounded-md px-5 py-3 text-base font-semibold',
    md: 'rounded-md px-4 py-2 font-medium',
    sm: 'rounded-md px-3 py-1.5 text-sm font-medium',
    icon: 'size-10.5 shrink-0 rounded-md',
  }[size]
  switch (variant) {
    case 'primary':
      return `${base} ${boxed} bg-accent text-surface hover:bg-accent-hover active:bg-accent-hover`
    case 'secondary':
      return `${base} ${boxed} border border-line-strong bg-surface text-ink hover:bg-surface-muted active:bg-line-soft`
    case 'danger':
      return `${base} ${boxed} border border-danger/40 bg-surface text-danger hover:bg-danger-tint active:bg-danger-tint`
    case 'link':
      return `${base} rounded-sm text-accent hover:underline`
    case 'dangerLink':
      return `${base} rounded-sm text-danger hover:underline`
    case 'rail':
      return `${base} ${boxed} text-rail-ink hover:bg-rail-raised hover:text-rail-ink-strong active:bg-rail-raised`
  }
})
</script>

<template>
  <RouterLink
    v-if="to"
    :to="to"
    :class="classes"
  >
    <slot />
  </RouterLink>
  <button
    v-else
    :type="type"
    :class="classes"
  >
    <slot />
  </button>
</template>
