<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterView } from 'vue-router'

import { Menu } from '@lucide/vue'

import AppButton from '@/shared/components/AppButton.vue'
import AppSidebar from '@/shared/components/AppSidebar.vue'
import LogoMark from '@/shared/components/LogoMark.vue'
import NoticeBar from '@/shared/components/NoticeBar.vue'
import SyncAnnouncer from '@/shared/components/SyncAnnouncer.vue'
import SyncStatusIndicator from '@/shared/components/SyncStatusIndicator.vue'
import UnknownBarcodePanel from '@/shared/components/UnknownBarcodePanel.vue'
import { useConfirm } from '@/shared/composables/useConfirm'
import { useScanLookup } from '@/shared/composables/useScanLookup'
import { useScannerListener } from '@/shared/composables/useScanner'
import { outboxService } from '@/shared/services/outbox.service'
import { useSessionStore } from '@/shared/stores/session.store'
import { useShellStore } from '@/shared/stores/shell.store'
import { useSyncStore } from '@/shared/stores/sync.store'

// The frame around every signed-in page: the graphite sidebar (a slide-in
// menu on phones), the banners that say why syncing stopped, the notice line,
// and hardware scanning anywhere.
const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const sync = useSyncStore()
const confirm = useConfirm()
const shell = useShellStore()
const route = useRoute()
const menuButton = useTemplateRef<InstanceType<typeof AppButton>>('menu-button')

// The phone menu: focus moves into it on open and back to the menu button on
// close; Esc, the backdrop and any navigation close it.
const closeMenu = () => {
  shell.menuOpen = false
}
watch(() => shell.menuOpen, async (open) => {
  await nextTick()
  if (open) document.querySelector<HTMLElement>('#app-sidebar nav a')?.focus()
  else (menuButton.value?.$el as HTMLElement | undefined)?.focus()
})
watch(() => route.fullPath, closeMenu)
const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && shell.menuOpen) closeMenu()
}
onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})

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
  <div
    class="
      min-h-dvh bg-ground
      md:flex
      print:block print:min-h-0 print:bg-surface
    "
  >
    <SyncAnnouncer />
    <AppSidebar
      class="print:hidden"
      @sign-out="signOut"
    />
    <button
      v-if="shell.menuOpen"
      type="button"
      class="
        fixed inset-0 z-30 bg-backdrop
        md:hidden
      "
      :aria-label="t('layout.closeMenu')"
      tabindex="-1"
      @click="closeMenu"
    />

    <div class="flex min-w-0 flex-1 flex-col">
      <header
        class="
          sticky top-0 z-20 flex h-14 items-center gap-3 bg-rail px-2
          md:hidden
          print:hidden
        "
      >
        <AppButton
          ref="menu-button"
          variant="rail"
          size="sm"
          :aria-label="t('layout.menu')"
          :aria-expanded="shell.menuOpen"
          aria-controls="app-sidebar"
          @click="shell.menuOpen = true"
        >
          <Menu :size="22" />
        </AppButton>
        <LogoMark class="w-8 text-rail-ink-strong" />
        <span class="flex-1 truncate font-bold text-rail-ink-strong">{{ session.shop?.tenant.name ?? t('app.title') }}</span>
        <SyncStatusIndicator
          variant="compact"
          class="pr-2"
        />
      </header>

      <div
        v-if="sync.status.phase === 'signInRequired'"
        class="
          bg-danger-tint text-danger
          print:hidden
        "
        role="alert"
      >
        <div
          class="
            flex flex-wrap items-center gap-3 px-4 py-2 text-sm
            md:px-8
          "
        >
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
        class="
          bg-danger-tint text-danger
          print:hidden
        "
        role="alert"
      >
        <div
          class="
            px-4 py-2 text-sm
            md:px-8
          "
        >
          {{ t('sync.banner.accessDenied') }}
        </div>
      </div>

      <NoticeBar
        class="
          sticky top-14 z-10
          md:top-0
          print:hidden
        "
      />

      <main
        class="
          mx-auto w-full max-w-7xl px-4 py-5 outline-none
          md:px-8 md:py-7
          print:max-w-none print:px-1 print:py-0
        "
      >
        <RouterView />
      </main>
    </div>

    <UnknownBarcodePanel
      v-if="unknownCode"
      :key="unknownCode"
      :code="unknownCode"
      @close="dismiss"
    />
  </div>
</template>
