<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import LogoMark from '@/shared/components/LogoMark.vue'

// The signed-out pages (sign-in, forgot and set password): the brand above
// one card on the blue-grey ground.
defineProps<{ title: string }>()

const { t } = useI18n()
</script>

<template>
  <main class="flex min-h-dvh flex-col items-center justify-center gap-6 bg-ground p-4">
    <p class="flex items-center gap-3 text-2xl font-bold tracking-tight text-ink">
      <LogoMark class="w-12" />
      {{ t('app.title') }}
    </p>
    <div class="w-full max-w-sm rounded-xl bg-surface p-6 shadow-sm ring-1 ring-line">
      <h1 class="mb-6 text-xl font-bold tracking-tight">
        {{ title }}
      </h1>
      <slot />
    </div>
  </main>
</template>
