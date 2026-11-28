<script setup lang="ts">
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import { RouterLink } from 'vue-router'

// The app's buttons. With `to` it is a link that looks like a button. Width
// and layout come from the caller's class.
const props = withDefaults(defineProps<{
  variant?: 'primary' | 'secondary' | 'danger' | 'link' | 'dangerLink'
  size?: 'md' | 'sm'
  type?: 'button' | 'submit'
  to?: RouteLocationRaw
}>(), { variant: 'primary', size: 'md', type: 'button', to: undefined })

const classes = computed(() => {
  const boxed = props.size === 'md' ? 'rounded-lg px-4 py-2' : 'rounded-lg px-3 py-1.5 text-sm'
  switch (props.variant) {
    case 'primary':
      return `${boxed} bg-blue-600 font-medium text-white hover:bg-blue-700 disabled:opacity-60`
    case 'secondary':
      return `${boxed} border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-60`
    case 'danger':
      return `${boxed} border border-red-200 bg-white text-red-700 hover:bg-red-50 disabled:opacity-60`
    case 'link':
      return 'text-blue-600 hover:underline disabled:opacity-60'
    case 'dangerLink':
      return 'text-red-700 hover:underline disabled:opacity-60'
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
