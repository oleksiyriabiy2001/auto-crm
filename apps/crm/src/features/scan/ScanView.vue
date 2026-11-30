<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { BarcodeTextSchema } from '@auto-crm/core'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'

import ScanList from './components/ScanList.vue'
import ScanLookupCard from './components/ScanLookupCard.vue'
import { useScanDraft } from './composables/useScanDraft'
import type { ListMode, ScanMode } from './scan-list'
import { ScanModeSchema } from './scan-list'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import CameraScanner from '@/shared/components/CameraScanner.vue'
import UnknownBarcodePanel from '@/shared/components/UnknownBarcodePanel.vue'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { isScanSoundOn, setScanSound, useScanFeedback } from '@/shared/composables/useScanFeedback'
import { useScanHandler } from '@/shared/composables/useScanner'
import { serviceErrorMessage } from '@/shared/labels'
import { productService } from '@/shared/services/product.service'
import { useSessionStore } from '@/shared/stores/session.store'

// SCN-3: scanning as work. Lookup shows each scanned product; receive, sale
// and consume build a list (each scan adds one) that is recorded together.
// While open, this screen takes scans from the app-wide lookup. A code can
// also be typed, for when there is no scanner.
const { t } = useI18n()
const session = useSessionStore()
const feedback = useScanFeedback()
const draft = useScanDraft(`auto-crm:scan:${session.session?.userId ?? 'anonymous'}`)

// Null in lookup mode, which has no list.
const listMode = computed<ListMode | null>(() => (draft.mode.value === 'lookup' ? null : draft.mode.value))

const products = useLiveQuery(() => productService.list())
const productsById = computed(() => new Map((products.data.value ?? []).map((product) => [product.id, product])))

const typed = shallowRef('')
const lookedUpId = shallowRef<Id | null>(null)
const lookedUp = computed(() => (lookedUpId.value === null ? null : productsById.value.get(lookedUpId.value) ?? null))
const unknownCode = shallowRef<string | null>(null)
const recorded = shallowRef<string | null>(null)
const soundOn = shallowRef(isScanSoundOn())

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
      feedback.signal('unknown', t('scan.unknown', { code: code.data }))
      return
    }
    unknownCode.value = null
    const mode = listMode.value
    if (mode === null) {
      lookedUpId.value = product.id
      feedback.signal('found', t('scan.found', { name: product.name }))
      return
    }
    draft.add(mode, product.id)
    const quantity = draft.lists.value[mode].find((line) => line.productId === product.id)?.quantity ?? '1'
    feedback.signal('found', t('scan.added', { name: product.name, quantity }))
  } catch (error) {
    feedback.signal('error', serviceErrorMessage(error))
  }
}

useScanHandler(handleCode)

const submitTyped = async () => {
  await handleCode(typed.value)
  typed.value = ''
}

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
    <h1 class="text-2xl font-semibold">
      {{ t('scan.title') }}
    </h1>

    <div
      class="flex flex-wrap gap-2"
      role="group"
      :aria-label="t('scan.modesLabel')"
    >
      <AppButton
        v-for="mode in ScanModeSchema.options"
        :key="mode"
        :variant="draft.mode.value === mode ? 'primary' : 'secondary'"
        :aria-pressed="draft.mode.value === mode"
        @click="draft.setMode(mode)"
      >
        {{ modeLabel(mode) }}
      </AppButton>
    </div>

    <CameraScanner @scan="handleCode" />

    <form
      class="flex flex-wrap gap-2"
      @submit.prevent="submitTyped"
    >
      <label class="min-w-48 flex-1">
        <span class="sr-only">{{ t('scan.typed') }}</span>
        <AppInput
          v-model="typed"
          inputmode="numeric"
          autocomplete="off"
          :placeholder="t('scan.typed')"
          class="w-full"
        />
      </label>
      <AppButton
        type="submit"
        variant="secondary"
      >
        {{ listMode === null ? t('scan.typedFind') : t('scan.typedAdd') }}
      </AppButton>
    </form>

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
      class="text-sm text-green-700"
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
        class="rounded-lg bg-white p-6 text-center text-gray-500 ring-1 ring-gray-200"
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
