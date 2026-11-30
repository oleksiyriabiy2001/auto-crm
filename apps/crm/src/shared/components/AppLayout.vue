<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterLink, RouterView, useRouter } from 'vue-router'

import AppButton from '@/shared/components/AppButton.vue'
import ScanFeedbackBar from '@/shared/components/ScanFeedbackBar.vue'
import SyncStatusIndicator from '@/shared/components/SyncStatusIndicator.vue'
import UnknownBarcodePanel from '@/shared/components/UnknownBarcodePanel.vue'
import { useCan } from '@/shared/composables/useCan'
import { useScanLookup } from '@/shared/composables/useScanLookup'
import { useScannerListener } from '@/shared/composables/useScanner'
import { outboxService } from '@/shared/services/outbox.service'
import { useSessionStore } from '@/shared/stores/session.store'
import { useSyncStore } from '@/shared/stores/sync.store'

// The frame around every signed-in page: navigation, sync status, the
// banners that say why syncing stopped, and hardware scanning anywhere.
const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const sync = useSyncStore()
const can = useCan()

// Hardware scans on every signed-in page (SCN-1), answered by the app-wide
// lookup unless a screen takes over.
useScannerListener()
const { unknownCode, dismiss } = useScanLookup()

// Unsynced changes stay on the device and are pushed only when the same
// account signs in again (SPEC "Sessions while offline"), so signing out
// asks first.
const signOut = async () => {
  const unsynced = await outboxService.countUnsynced().catch(() => 0)
  if (unsynced > 0 && !window.confirm(t('layout.signOutUnsynced', { count: unsynced }))) return
  try {
    await session.signOut()
  } finally {
    await router.replace({ name: 'login' })
  }
}
</script>

<template>
  <div class="min-h-dvh bg-gray-50">
    <header class="border-b border-gray-200 bg-white">
      <div class="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <span class="min-w-0 font-semibold wrap-anywhere">{{ session.shop?.tenant.name ?? t('app.title') }}</span>
        <nav class="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <RouterLink
            :to="{ name: 'products' }"
            class="
              text-gray-700
              hover:text-gray-900
            "
            active-class="font-medium text-blue-700"
          >
            {{ t('layout.nav.products') }}
          </RouterLink>
          <RouterLink
            v-if="can('scan')"
            :to="{ name: 'scan' }"
            class="
              text-gray-700
              hover:text-gray-900
            "
            active-class="font-medium text-blue-700"
          >
            {{ t('layout.nav.scan') }}
          </RouterLink>
          <RouterLink
            v-if="can('adjustStock')"
            :to="{ name: 'stocktake' }"
            class="
              text-gray-700
              hover:text-gray-900
            "
            active-class="font-medium text-blue-700"
          >
            {{ t('layout.nav.stocktake') }}
          </RouterLink>
          <RouterLink
            v-if="can('manageCategories')"
            :to="{ name: 'categories' }"
            class="
              text-gray-700
              hover:text-gray-900
            "
            active-class="font-medium text-blue-700"
          >
            {{ t('layout.nav.categories') }}
          </RouterLink>
          <RouterLink
            v-if="can('viewReports')"
            :to="{ name: 'reports' }"
            class="
              text-gray-700
              hover:text-gray-900
            "
            active-class="font-medium text-blue-700"
          >
            {{ t('layout.nav.reports') }}
          </RouterLink>
          <RouterLink
            v-if="can('importExport')"
            :to="{ name: 'import-export' }"
            class="
              text-gray-700
              hover:text-gray-900
            "
            active-class="font-medium text-blue-700"
          >
            {{ t('layout.nav.importExport') }}
          </RouterLink>
          <RouterLink
            v-if="can('viewReports')"
            :to="{ name: 'audit' }"
            class="
              text-gray-700
              hover:text-gray-900
            "
            active-class="font-medium text-blue-700"
          >
            {{ t('layout.nav.audit') }}
          </RouterLink>
          <RouterLink
            :to="{ name: 'attention' }"
            class="
              flex items-center gap-1.5 text-gray-700
              hover:text-gray-900
            "
            active-class="font-medium text-blue-700"
          >
            {{ t('layout.nav.attention') }}
            <span
              v-if="sync.status.rejectedCount > 0"
              class="rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white"
            >{{ sync.status.rejectedCount }}</span>
          </RouterLink>
        </nav>
        <SyncStatusIndicator class="ml-auto" />
        <div class="flex items-center gap-3 text-sm">
          <span class="min-w-0 wrap-anywhere text-gray-600">{{ session.shop?.profile.displayName }}</span>
          <AppButton
            variant="secondary"
            size="sm"
            @click="signOut"
          >
            {{ t('layout.signOut') }}
          </AppButton>
        </div>
      </div>
    </header>

    <div
      v-if="sync.status.phase === 'signInRequired'"
      class="bg-red-50 text-red-800"
      role="alert"
    >
      <div class="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-2 text-sm">
        {{ t('sync.banner.signInRequired') }}
        <button
          type="button"
          class="font-medium underline"
          @click="signOut"
        >
          {{ t('sync.banner.signInAgain') }}
        </button>
      </div>
    </div>
    <div
      v-else-if="sync.status.phase === 'accessDenied'"
      class="bg-red-50 text-red-800"
      role="alert"
    >
      <div class="mx-auto max-w-6xl px-4 py-2 text-sm">
        {{ t('sync.banner.accessDenied') }}
      </div>
    </div>

    <ScanFeedbackBar />

    <main class="mx-auto max-w-6xl p-4 outline-none">
      <RouterView />
    </main>

    <UnknownBarcodePanel
      v-if="unknownCode"
      :key="unknownCode"
      :code="unknownCode"
      @close="dismiss"
    />
  </div>
</template>
