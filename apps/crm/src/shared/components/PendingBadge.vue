<script setup lang="ts">
import { useI18n } from 'vue-i18n'

// Marks a row the server has not confirmed yet. Dashed, so it never reads as
// a low-stock or error state.
const { t } = useI18n()
</script>

<template>
  <span
    class="
      rounded-sm border border-dashed border-warning bg-surface px-1.5 py-px text-xs font-medium
      whitespace-nowrap text-warning
    "
    :title="t('sync.pendingHint')"
  >
    {{ t('sync.pending') }}
  </span>
</template>
