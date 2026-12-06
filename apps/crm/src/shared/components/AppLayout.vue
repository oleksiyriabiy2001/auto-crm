<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterView } from 'vue-router'

import AppButton from '@/shared/components/AppButton.vue'
import AppNav from '@/shared/components/AppNav.vue'
import ScanFeedbackBar from '@/shared/components/ScanFeedbackBar.vue'
import SyncStatusIndicator from '@/shared/components/SyncStatusIndicator.vue'
import UnknownBarcodePanel from '@/shared/components/UnknownBarcodePanel.vue'
import { useConfirm } from '@/shared/composables/useConfirm'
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
const confirm = useConfirm()

// Hardware scans on every signed-in page (SCN-1), answered by the app-wide
// lookup unless a screen takes over.
useScannerListener()
const { unknownCode, dismiss } = useScanLookup()

// Unsynced changes stay on the device and are pushed only when the same
// account signs in again (SPEC "Sessions while offline"), so signing out
// asks first.
const signOut = async () => {
  const unsynced = await outboxService.countUnsynced().catch(() => 0)
  if (unsynced > 0 && !(await confirm({ message: t('layout.signOutUnsynced', { count: unsynced }), confirmLabel: t('layout.signOut') }))) return
  try {
    await session.signOut()
  } finally {
    await router.replace({ name: 'login' })
  }
}
</script>

<template>
  <div class="min-h-dvh bg-ground">
    <header class="border-b border-line bg-surface">
      <div class="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <span class="min-w-0 font-semibold wrap-anywhere">{{ session.shop?.tenant.name ?? t('app.title') }}</span>
        <AppNav />
        <SyncStatusIndicator class="ml-auto" />
        <div class="flex items-center gap-3 text-sm">
          <span class="min-w-0 wrap-anywhere text-ink-muted">{{ session.shop?.profile.displayName }}</span>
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
      class="bg-danger-tint text-danger"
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
      class="bg-danger-tint text-danger"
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
