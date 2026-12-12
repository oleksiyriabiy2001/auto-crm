<script setup lang="ts">
import type { Capability } from '@auto-crm/core'
import type { Component } from 'vue'
import { ArrowDownUp, ChartColumn, ClipboardCheck, FolderTree, History, Package, ScanBarcode, Settings, TriangleAlert, Wallet } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { useCan } from '@/shared/composables/useCan'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { settingsService } from '@/shared/services/settings.service'
import { useSyncStore } from '@/shared/stores/sync.store'

// The signed-in pages, in menu order, each shown only to roles that may open
// it (the route guard checks again). Needs attention carries the number of
// changes the server refused. Collapsed to the icon rail, the labels stay for
// screen readers and show as tooltips.
const { collapsed } = defineProps<{ collapsed: boolean }>()

interface NavItem {
  route: string
  label: string
  icon: Component
  capability?: Capability
  badge?: number
}

const { t } = useI18n()
const can = useCan()
const sync = useSyncStore()
// The shift page only for shops with shifts on.
const settings = useLiveQuery(() => settingsService.get())

const items = computed(() => {
  const all: NavItem[] = [
    { route: 'products', label: t('layout.nav.products'), icon: Package },
    { route: 'scan', label: t('layout.nav.scan'), icon: ScanBarcode, capability: 'scan' },
    ...(settings.data.value?.shiftsEnabled ? [{ route: 'shift', label: t('layout.nav.shift'), icon: Wallet, capability: 'workShifts' as const }] : []),
    { route: 'stocktake', label: t('layout.nav.stocktake'), icon: ClipboardCheck, capability: 'adjustStock' },
    { route: 'categories', label: t('layout.nav.categories'), icon: FolderTree, capability: 'manageCategories' },
    { route: 'reports', label: t('layout.nav.reports'), icon: ChartColumn, capability: 'viewReports' },
    { route: 'import-export', label: t('layout.nav.importExport'), icon: ArrowDownUp, capability: 'importExport' },
    { route: 'audit', label: t('layout.nav.audit'), icon: History, capability: 'viewReports' },
    { route: 'settings', label: t('layout.nav.settings'), icon: Settings, capability: 'manageSettings' },
    { route: 'attention', label: t('layout.nav.attention'), icon: TriangleAlert, badge: sync.status.rejectedCount },
  ]
  return all.filter((item) => item.capability === undefined || can(item.capability))
})
</script>

<template>
  <nav class="flex flex-col gap-0.5">
    <RouterLink
      v-for="item in items"
      :key="item.route"
      :to="{ name: item.route }"
      :title="collapsed ? item.label : undefined"
      class="
        relative flex items-center gap-3 rounded-md py-2 font-medium text-rail-ink transition-colors
        duration-150
        hover:bg-rail-raised hover:text-rail-ink-strong
      "
      :class="collapsed ? 'justify-center px-0' : 'px-3'"
      active-class="bg-rail-raised text-rail-ink-strong"
    >
      <component
        :is="item.icon"
        class="shrink-0"
      />
      <span :class="collapsed ? 'sr-only' : 'min-w-0 flex-1'">{{ item.label }}</span>
      <span
        v-if="item.badge"
        class="rounded-full bg-danger px-1.5 text-xs font-semibold text-surface"
        :class="collapsed && 'absolute top-0.5 right-1'"
      >{{ item.badge }}</span>
    </RouterLink>
  </nav>
</template>
