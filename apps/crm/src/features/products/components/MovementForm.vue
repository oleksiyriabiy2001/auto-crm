<script setup lang="ts">
import { movementCapability, MovementTypeSchema, sumStock, toQuantityDelta } from '@auto-crm/core'
import { computed, nextTick, reactive, shallowRef, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

import type { MovementForm as MovementFields } from '../products.schema'
import { invalidFields, MovementFormSchema } from '../products.schema'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import AppSelect from '@/shared/components/AppSelect.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useCan } from '@/shared/composables/useCan'
import { formatQuantity } from '@/shared/format'
import { movementTypeLabel, serviceErrorMessage, unitLabel } from '@/shared/labels'
import type { ProductView } from '@/shared/services/product.service'
import { stockService } from '@/shared/services/stock.service'

// STK-1: record a movement. STK-3: adjustments need a note and the admin
// role, so staff only see receive, sale and consume. STK-2: a movement that
// takes stock below zero is warned about but saved.
const { product } = defineProps<{ product: ProductView }>()

const { t } = useI18n()
const can = useCan()

const types = computed(() => MovementTypeSchema.options.filter((type) => can(movementCapability(type))))
const form = reactive<MovementFields>({ type: 'receive', quantity: '', note: '' })
// The fields that failed validation, replaced on every submit.
const invalid = shallowRef<Partial<Record<string, true>>>({})
const error = shallowRef<string | null>(null)
const saved = shallowRef<string | null>(null)
const submitting = shallowRef(false)
const formEl = useTemplateRef<HTMLFormElement>('form')

// Only an adjustment takes a sign and needs a note (STK-3).
const isAdjustment = computed(() => form.type === 'adjustment')
const quantityPlaceholder = computed(() => (isAdjustment.value ? t('products.movement.signedPlaceholder') : t('products.detail.columns.quantity')))
const notePlaceholder = computed(() => (isAdjustment.value ? t('products.movement.noteRequired') : t('products.movement.noteOptional')))
const quantityError = computed(() => {
  if (!invalid.value.quantity) return null
  return isAdjustment.value ? t('products.movement.invalidSigned') : t('products.movement.invalidQuantity')
})
const noteError = computed(() => (invalid.value.note ? t('products.movement.noteMissing') : null))

// Stock after this movement, while the quantity typed is valid. A missing
// adjustment note does not change the stock, so the preview fills one in.
const stockAfter = computed(() => {
  const parsed = MovementFormSchema.safeParse({ ...form, note: form.note || 'x' })
  if (!parsed.success) return null
  return sumStock([{ quantityDelta: product.quantity }, { quantityDelta: toQuantityDelta(parsed.data.type, parsed.data.quantity) }])
})
const negativeWarning = computed(() => {
  if (stockAfter.value === null || stockAfter.value >= 0) return null
  return t('products.movement.willBeNegative', { quantity: `${formatQuantity(stockAfter.value)} ${unitLabel(product.unit)}` })
})

const submit = async () => {
  error.value = null
  saved.value = null
  const parsed = MovementFormSchema.safeParse(form)
  invalid.value = parsed.success ? {} : invalidFields(parsed.error)
  if (!parsed.success) {
    // The field's label holds the error, so a screen reader reads both.
    await nextTick()
    formEl.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }

  submitting.value = true
  try {
    await stockService.recordMovement({ productId: product.id, ...parsed.data })
    saved.value = t('products.movement.saved', { type: movementTypeLabel(parsed.data.type) })
    form.quantity = ''
    form.note = ''
  } catch (e) {
    error.value = serviceErrorMessage(e)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <form
    ref="form"
    class="space-y-3 rounded-xl bg-white p-4 ring-1 ring-gray-200"
    novalidate
    @submit.prevent="submit"
  >
    <h2 class="font-semibold">
      {{ t('products.movement.title') }}
    </h2>

    <div
      class="
        grid gap-3
        sm:grid-cols-[auto_10rem_1fr_auto] sm:items-start
      "
    >
      <label class="block">
        <span class="sr-only">{{ t('products.detail.columns.type') }}</span>
        <AppSelect
          v-model="form.type"
          class="w-full"
        >
          <option
            v-for="option in types"
            :key="option"
            :value="option"
          >
            {{ movementTypeLabel(option) }}
          </option>
        </AppSelect>
      </label>
      <label class="block">
        <span class="sr-only">{{ t('products.detail.columns.quantity') }}</span>
        <AppInput
          v-model="form.quantity"
          inputmode="decimal"
          :placeholder="quantityPlaceholder"
          class="w-full"
          :invalid="invalid.quantity"
        />
        <span
          v-if="quantityError"
          class="mt-1 block text-sm text-red-600"
        >
          {{ quantityError }}
        </span>
      </label>
      <label class="block">
        <span class="sr-only">{{ t('products.detail.columns.note') }}</span>
        <AppInput
          v-model="form.note"
          :placeholder="notePlaceholder"
          class="w-full"
          :invalid="invalid.note"
        />
        <span
          v-if="noteError"
          class="mt-1 block text-sm text-red-600"
        >{{ noteError }}</span>
      </label>
      <AppButton
        type="submit"
        :disabled="submitting"
      >
        {{ t('products.movement.submit') }}
      </AppButton>
    </div>

    <p
      v-if="negativeWarning"
      class="text-sm text-amber-700"
    >
      {{ negativeWarning }}
    </p>
    <ErrorAlert v-if="error">
      {{ error }}
    </ErrorAlert>
    <p
      v-else-if="saved"
      class="text-sm text-green-700"
      role="status"
    >
      {{ saved }}
    </p>
  </form>
</template>
