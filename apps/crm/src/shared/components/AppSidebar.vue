<script setup lang="ts">
import { LogOut, PanelLeftClose, PanelLeftOpen, X } from '@lucide/vue'
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import AppNav from '@/shared/components/AppNav.vue'
import LogoMark from '@/shared/components/LogoMark.vue'
import SyncStatusIndicator from '@/shared/components/SyncStatusIndicator.vue'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { useMediaQuery } from '@/shared/composables/useMediaQuery'
import { settingsService } from '@/shared/services/settings.service'
import { useSessionStore } from '@/shared/stores/session.store'
import { useShellStore } from '@/shared/stores/shell.store'

// The graphite sidebar: the logo and shop, navigation, sync status, the user
// and sign-out. On a desk screen it is a column that collapses to an icon
// rail (remembered per device); on a phone it slides in from the top bar's
// menu button and is out of the way (and out of the accessibility tree) when
// closed. Sign-out is the layout's, so the banner can use it too.
const emit = defineEmits<{ signOut: [] }>()

const { t } = useI18n()
const session = useSessionStore()
const shell = useShellStore()
const wide = useMediaQuery('(min-width: 48rem)')

// Only a wide screen has the icon rail; the phone menu always shows labels.
const rail = computed(() => wide.value && shell.collapsed)
const collapseLabel = computed(() => (shell.collapsed ? t('layout.expand') : t('layout.collapse')))
const settings = useLiveQuery(() => settingsService.get())
// The name the shop gave itself (SET-1); until the first sync brings it, the
// name the shop was created with.
const shopName = computed(() => settings.data.value?.displayName ?? session.shop?.tenant.name ?? t('app.title'))
</script>

<template>
  <aside
    id="app-sidebar"
    class="
      fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-rail px-3 pt-4 pb-3 text-rail-ink
      transition-[width,translate] duration-200
      md:sticky md:top-0 md:h-dvh md:translate-x-0
    "
    :class="[
      rail ? 'md:w-16 md:px-2' : 'md:w-60',
      shell.menuOpen ? 'translate-x-0' : 'max-md:invisible max-md:-translate-x-full',
    ]"
  >
    <div
      class="flex items-center gap-2.5 pb-1"
      :class="rail ? 'justify-center' : 'px-2'"
    >
      <LogoMark class="w-9 text-rail-ink-strong" />
      <span
        v-if="!rail"
        class="flex-1 text-lg font-bold tracking-tight text-rail-ink-strong"
      >{{ t('app.title') }}</span>
      <AppButton
        variant="rail"
        size="sm"
        class="md:hidden"
        :aria-label="t('layout.closeMenu')"
        @click="shell.menuOpen = false"
      >
        <X />
      </AppButton>
    </div>
    <p
      v-if="!rail"
      class="truncate px-2 pb-4 text-sm text-rail-muted"
      :title="shopName"
    >
      {{ shopName }}
    </p>
    <div
      v-else
      class="pb-4"
    />

    <AppNav
      :collapsed="rail"
      class="min-h-0 flex-1 overflow-y-auto"
    />

    <div
      class="mt-3 flex flex-col gap-2 border-t border-rail-line pt-3"
      :class="rail ? 'items-center' : 'px-2'"
    >
      <SyncStatusIndicator :variant="rail ? 'compact' : 'full'" />
      <p
        v-if="!rail"
        class="truncate pt-1 text-sm text-rail-ink"
      >
        {{ session.shop?.profile.displayName }}
      </p>
      <div
        class="flex gap-1"
        :class="rail ? 'flex-col items-center' : '-mx-2 items-center justify-between'"
      >
        <AppButton
          variant="rail"
          size="sm"
          :aria-label="rail ? t('layout.signOut') : undefined"
          :title="rail ? t('layout.signOut') : undefined"
          @click="emit('signOut')"
        >
          <LogOut />
          <span v-if="!rail">{{ t('layout.signOut') }}</span>
        </AppButton>
        <AppButton
          variant="rail"
          size="sm"
          class="max-md:hidden"
          :aria-label="collapseLabel"
          :title="collapseLabel"
          :aria-expanded="!shell.collapsed"
          aria-controls="app-sidebar"
          @click="shell.collapsed = !shell.collapsed"
        >
          <PanelLeftOpen v-if="shell.collapsed" />
          <PanelLeftClose v-else />
        </AppButton>
      </div>
    </div>
  </aside>
</template>
