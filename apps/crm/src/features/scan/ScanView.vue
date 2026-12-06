<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { BarcodeTextSchema } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import ScanList from './components/ScanList.vue'
import ScanLookupCard from './components/ScanLookupCard.vue'
import { useScanDraft } from './composables/useScanDraft'
import type { ListMode, ScanMode } from './scan-list'
import { ScanModeSchema } from './scan-list'
import AppButton from '@/shared/components/AppButton.vue'
import CameraScanner from '@/shared/components/CameraScanner.vue'
import TypedCodeForm from '@/shared/components/TypedCodeForm.vue'
import UnknownBarcodePanel from '@/shared/components/UnknownBarcodePanel.vue'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { isScanSoundOn, setScanSound, useNotice } from '@/shared/composables/useNotice'
import { useScanHandler } from '@/shared/composables/useScanner'
import { serviceErrorMessage } from '@/shared/utils/labels'
import { productService } from '@/shared/services/product.service'
import { useSessionStore } from '@/shared/stores/session.store'

// SCN-3: scanning as work. Lookup shows each scanned product; receive, sale
// and consume build a list (each scan adds one) that is recorded together.
// While open, this screen takes scans from the app-wide lookup. A code can
// also be typed, for when there is no scanner.
const { t } = useI18n()
const session = useSessionStore()
const notice = useNotice()
const draft = useScanDraft(`auto-crm:scan:${session.session?.userId ?? 'anonymous'}`)

// Null in lookup mode, which has no list.
const listMode = computed<ListMode | null>(() => (draft.mode.value === 'lookup' ? null : draft.mode.value))

const products = useLiveQuery(() => productService.list())
const productsById = computed(() => new Map((products.data.value ?? []).map((product) => [product.id, product])))

const lookedUpId = ref<Id | null>(null)
const lookedUp = computed(() => (lookedUpId.value === null ? null : productsById.value.get(lookedUpId.value) ?? null))
const unknownCode = ref<string | null>(null)
const recorded = ref<string | null>(null)
const soundOn = ref(isScanSoundOn())

const typedLabel = computed(() => (listMode.value === null ? t('scan.typedFind') : t('scan.typedAdd')))

const modeLabel = (mode: ScanMode): string => {
  switch (mode) {
    case 'lookup':
      return t('scan.modes.lookup')
    case 'receive':
      return t('scan.modes.receive')
    case 'sale':
      return t('scan.modes.sale')
    case 'consume':
      return t('scan.modes.consume')
  }
}

const handleCode = async (text: string) => {
  const code = BarcodeTextSchema.safeParse(text)
  if (!code.success) return
  recorded.value = null
  try {
    const product = await productService.findByBarcode(code.data)
    if (!product) {
      unknownCode.value = code.data
      notice.notify('warning', t('scan.unknown', { code: code.data }), { sound: true })
      return
    }
    unknownCode.value = null
    const mode = listMode.value
    if (mode === null) {
      lookedUpId.value = product.id
      notice.notify('success', t('scan.found', { name: product.name }), { sound: true })
      return
    }
    draft.add(mode, product.id)
    const quantity = draft.lists.value[mode].find((line) => line.productId === product.id)?.quantity ?? '1'
    notice.notify('success', t('scan.added', { name: product.name, quantity }), { sound: true })
  } catch (error) {
    notice.notify('error', serviceErrorMessage(error), { sound: true })
  }
}

useScanHandler(handleCode)

const modes = computed(() => ScanModeSchema.options.map((mode) => ({ mode, label: modeLabel(mode), active: draft.mode.value === mode })))

const toggleSound = () => {
  soundOn.value = !soundOn.value
  setScanSound(soundOn.value)
}

const setQuantity = (productId: Id, quantity: string) => {
  if (listMode.value) draft.setQuantity(listMode.value, productId, quantity)
}

const remove = (productId: Id) => {
  if (listMode.value) draft.remove(listMode.value, productId)
}

const onRecorded = (count: number) => {
  if (listMode.value) draft.clear(listMode.value)
  recorded.value = t('scan.saved', { count })
}
</script>

<template>
  <section class="max-w-3xl space-y-4">
    <h1 class="text-2xl font-bold tracking-tight">
      {{ t('scan.title') }}
    </h1>

    <div
      class="
        grid grid-cols-2 gap-2
        sm:flex sm:flex-wrap
      "
      role="group"
      :aria-label="t('scan.modesLabel')"
    >
      <AppButton
        v-for="{ mode, label, active } in modes"
        :key="mode"
        size="lg"
        :variant="active ? 'primary' : 'secondary'"
        :aria-pressed="active"
        @click="draft.setMode(mode)"
      >
        {{ label }}
      </AppButton>
    </div>

    <CameraScanner @scan="handleCode" />

    <TypedCodeForm
      :submit-label="typedLabel"
      @submit="handleCode"
    />

    <label class="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        class="size-4"
        :checked="soundOn"
        @change="toggleSound"
      >
      {{ t('scan.sound') }}
    </label>

    <p
      v-if="recorded"
      class="text-sm text-success"
      role="status"
    >
      {{ recorded }}
    </p>

    <template v-if="listMode === null">
      <ScanLookupCard
        v-if="lookedUp"
        :product="lookedUp"
      />
      <p
        v-else
        class="rounded-lg bg-surface p-6 text-center text-ink-subtle ring-1 ring-line"
      >
        {{ t('scan.lookupEmpty') }}
      </p>
    </template>
    <ScanList
      v-else
      :mode="listMode"
      :lines="draft.lists.value[listMode]"
      :products="productsById"
      @set-quantity="setQuantity"
      @remove="remove"
      @recorded="onRecorded"
    />

    <UnknownBarcodePanel
      v-if="unknownCode"
      :key="unknownCode"
      :code="unknownCode"
      @close="unknownCode = null"
    />
  </section>
</template>
