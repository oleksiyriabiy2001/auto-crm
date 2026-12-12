<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import type { SaleContext } from '@/shared/services/shift.service'

// Why a sale cannot be recorded yet with shifts on, and where to fix it.
const { context } = defineProps<{ context: SaleContext }>()

const { t } = useI18n()

const message = computed(() => {
  if (context.register === null) return t('shift.sale.noRegister')
  if (context.state === 'notOpened') return t('shift.sale.notOpened', { register: context.register.name })
  return t('shift.sale.closed', { register: context.register.name })
})
</script>

<template>
  <p class="rounded-lg bg-warning-tint p-3 text-sm text-ink">
    {{ message }}
    <RouterLink
      :to="{ name: 'shift' }"
      class="
        font-medium text-accent underline
        hover:no-underline
      "
    >
      {{ t('shift.sale.goToShift') }}
    </RouterLink>
  </p>
</template>
