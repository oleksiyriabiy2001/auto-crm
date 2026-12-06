<script setup lang="ts">
import type { Capability } from '@auto-crm/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { useCan } from '@/shared/composables/useCan'
import { useSyncStore } from '@/shared/stores/sync.store'

// The signed-in pages, in menu order, each shown only to roles that may open
// it (the route guard checks again). Needs attention carries the number of
// changes the server refused.
interface NavItem {
  route: string
  label: string
  capability?: Capability
  badge?: number
}

const { t } = useI18n()
const can = useCan()
const sync = useSyncStore()

const items = computed(() => {
  const all: NavItem[] = [
    { route: 'products', label: t('layout.nav.products') },
    { route: 'scan', label: t('layout.nav.scan'), capability: 'scan' },
    { route: 'stocktake', label: t('layout.nav.stocktake'), capability: 'adjustStock' },
    { route: 'categories', label: t('layout.nav.categories'), capability: 'manageCategories' },
    { route: 'reports', label: t('layout.nav.reports'), capability: 'viewReports' },
    { route: 'import-export', label: t('layout.nav.importExport'), capability: 'importExport' },
    { route: 'audit', label: t('layout.nav.audit'), capability: 'viewReports' },
    { route: 'attention', label: t('layout.nav.attention'), badge: sync.status.rejectedCount },
  ]
  return all.filter((item) => item.capability === undefined || can(item.capability))
})
</script>

<template>
  <nav class="flex flex-wrap gap-x-4 gap-y-1 text-sm">
    <RouterLink
      v-for="item in items"
      :key="item.route"
      :to="{ name: item.route }"
      class="
        flex items-center gap-1.5 text-gray-700
        hover:text-gray-900
      "
      active-class="font-medium text-blue-700"
    >
      {{ item.label }}
      <span
        v-if="item.badge"
        class="rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white"
      >{{ item.badge }}</span>
    </RouterLink>
  </nav>
</template>
