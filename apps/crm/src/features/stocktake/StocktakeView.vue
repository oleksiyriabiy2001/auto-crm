<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { BarcodeTextSchema } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import PriceReview from './components/PriceReview.vue'
import ProductPicker from './components/ProductPicker.vue'
import StocktakeLines from './components/StocktakeLines.vue'
import { useStocktakeDraft } from './composables/useStocktakeDraft'
import { stocktakeAdjustments } from './stocktake-list'
import AppButton from '@/shared/components/AppButton.vue'
import CameraScanner from '@/shared/components/CameraScanner.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import TypedCodeForm from '@/shared/components/TypedCodeForm.vue'
import UnknownBarcodePanel from '@/shared/components/UnknownBarcodePanel.vue'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { useNotice } from '@/shared/composables/useNotice'
import { useScanHandler } from '@/shared/composables/useScanner'
import { formatDateTime } from '@/shared/utils/format'
import { serviceErrorMessage } from '@/shared/utils/labels'
import { productService } from '@/shared/services/product.service'
import { stockService } from '@/shared/services/stock.service'
import { useSessionStore } from '@/shared/stores/session.store'

// STK-5 (admins; the route checks the role): count stock by scanning, typing a
// code or picking a product by name, review the differences, then apply them
// as adjustments, all or nothing. While open, this screen takes scans from the
// app-wide lookup.
const { t } = useI18n()
const session = useSessionStore()
const notice = useNotice()
const draft = useStocktakeDraft(`auto-crm:stocktake:${session.session?.userId ?? 'anonymous'}`)

const products = useLiveQuery(() => productService.list())
const productList = computed(() => products.data.value ?? [])
const productsById = computed(() => new Map(productList.value.map((product) => [product.id, product])))

const unknownCode = ref<string | null>(null)
const uncountedAsZero = ref(false)
const confirmingCancel = ref(false)
const showInvalid = ref(false)
const reviewingPrices = ref(false)
const error = ref<string | null>(null)
const applied = ref<string | null>(null)
const busy = ref(false)

const linesEl = useTemplateRef<HTMLElement>('lines-element')

const counting = computed(() => draft.startedAt.value !== null)
const startedLabel = computed(() => (draft.startedAt.value === null ? '' : t('stocktake.started', { at: formatDateTime(draft.startedAt.value) })))

const plan = computed(() => {
  const startedAt = draft.startedAt.value
  if (startedAt === null) return null
  const counted = new Set(draft.lines.value.map((line) => line.productId))
  const uncounted = uncountedAsZero.value
    ? productList.value.filter((product) => !counted.has(product.id)).map((product) => ({ productId: product.id, quantity: product.quantity }))
    : []
  return stocktakeAdjustments(draft.lines.value, { note: t('stocktake.note', { at: formatDateTime(startedAt) }), uncounted })
})
const invalid = computed(() => new Set(showInvalid.value ? plan.value?.invalid ?? [] : []))
const adjustmentCount = computed(() => plan.value?.adjustments.length ?? 0)

const start = () => {
  applied.value = null
  error.value = null
  draft.start(new Date())
}

const handleCode = async (text: string) => {
  if (!counting.value) return
  const code = BarcodeTextSchema.safeParse(text)
  if (!code.success) return
  try {
    const product = await productService.findByBarcode(code.data)
    if (!product) {
      unknownCode.value = code.data
      notice.notify('warning', t('scan.unknown', { code: code.data }), { sound: true })
      return
    }
    unknownCode.value = null
    draft.addCount(product.id, product.quantity)
    const counted = draft.lines.value.find((line) => line.productId === product.id)?.counted ?? '1'
    notice.notify('success', t('scan.added', { name: product.name, quantity: counted }), { sound: true })
  } catch (e) {
    notice.notify('error', serviceErrorMessage(e), { sound: true })
  }
}

useScanHandler(handleCode)

const pick = (productId: Id) => {
  const product = productsById.value.get(productId)
  if (product) draft.addProduct(productId, product.quantity)
}

const apply = async () => {
  const current = plan.value
  if (!current) return
  error.value = null
  if (current.invalid.length > 0) {
    showInvalid.value = true
    error.value = t('stocktake.fixCounts')
    await nextTick()
    linesEl.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }
  if (current.adjustments.length === 0) {
    finishCount(t('stocktake.noDifferences'))
    return
  }
  busy.value = true
  try {
    await stockService.recordMovements(current.adjustments)
    finishCount(t('stocktake.applied', { count: current.adjustments.length }))
  } catch (e) {
    error.value = serviceErrorMessage(e)
  } finally {
    busy.value = false
  }
}

const finishCount = (message: string) => {
  draft.finish()
  showInvalid.value = false
  uncountedAsZero.value = false
  applied.value = message
}

const cancel = () => {
  draft.finish()
  confirmingCancel.value = false
  showInvalid.value = false
  error.value = null
}
</script>

<template>
  <section class="max-w-3xl space-y-4">
    <h1 class="text-2xl font-bold tracking-tight">
      {{ t('stocktake.title') }}
    </h1>

    <p
      v-if="applied"
      class="text-sm text-success"
      role="status"
    >
      {{ applied }}
    </p>

    <template v-if="!counting">
      <p class="text-ink-muted">
        {{ t('stocktake.intro') }}
      </p>
      <AppButton
        size="lg"
        @click="start"
      >
        {{ t('stocktake.start') }}
      </AppButton>
    </template>

    <template v-else>
      <p class="text-sm text-ink-muted">
        {{ startedLabel }}
      </p>

      <CameraScanner @scan="handleCode" />

      <TypedCodeForm
        :submit-label="t('scan.typedAdd')"
        @submit="handleCode"
      />

      <ProductPicker
        :products="productList"
        @pick="pick"
      />

      <p
        v-if="draft.lines.value.length === 0"
        class="rounded-lg bg-surface p-6 text-center text-ink-subtle ring-1 ring-line"
      >
        {{ t('stocktake.empty') }}
      </p>
      <div
        v-else
        ref="lines-element"
      >
        <StocktakeLines
          :lines="draft.lines.value"
          :products="productsById"
          :invalid="invalid"
          @set-counted="draft.setCounted"
          @remove="draft.remove"
        />
      </div>

      <div class="space-y-3">
        <AppButton
          variant="secondary"
          :aria-expanded="reviewingPrices"
          @click="reviewingPrices = !reviewingPrices"
        >
          {{ reviewingPrices ? t('stocktake.prices.hide') : t('stocktake.prices.show') }}
        </AppButton>
        <PriceReview v-if="reviewingPrices" />
      </div>

      <div class="space-y-3 rounded-xl bg-surface p-4 ring-1 ring-line">
        <label class="flex items-start gap-2 text-sm">
          <input
            v-model="uncountedAsZero"
            type="checkbox"
            class="mt-0.5 size-4"
          >
          {{ t('stocktake.uncountedAsZero') }}
        </label>
        <p class="text-sm text-ink-muted">
          {{ t('stocktake.summary', { count: adjustmentCount }) }}
        </p>
        <ErrorAlert v-if="error">
          {{ error }}
        </ErrorAlert>
        <div class="flex flex-wrap items-center gap-3">
          <AppButton
            :disabled="busy"
            @click="apply"
          >
            {{ t('stocktake.apply', { count: adjustmentCount }) }}
          </AppButton>
          <template v-if="confirmingCancel">
            <span class="text-sm">{{ t('stocktake.cancelQuestion') }}</span>
            <AppButton
              variant="danger"
              size="sm"
              @click="cancel"
            >
              {{ t('stocktake.cancelConfirm') }}
            </AppButton>
            <AppButton
              variant="secondary"
              size="sm"
              @click="confirmingCancel = false"
            >
              {{ t('stocktake.cancelKeep') }}
            </AppButton>
          </template>
          <AppButton
            v-else
            variant="dangerLink"
            class="text-sm"
            @click="confirmingCancel = true"
          >
            {{ t('stocktake.cancel') }}
          </AppButton>
        </div>
      </div>
    </template>

    <UnknownBarcodePanel
      v-if="unknownCode"
      :key="unknownCode"
      :code="unknownCode"
      @close="unknownCode = null"
    />
  </section>
</template>
