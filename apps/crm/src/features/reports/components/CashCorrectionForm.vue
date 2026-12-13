<script setup lang="ts">
import type { Overlaid, Shift } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import FormField from '@/shared/components/FormField.vue'
import { useNotice } from '@/shared/composables/useNotice'
import { serviceErrorMessage } from '@/shared/utils/labels'
import { MoneyTextSchema, toMoneyText } from '@/shared/utils/number-text'
import { shiftService } from '@/shared/services/shift.service'

// An admin corrects a shift's opening cash, and its counted cash once someone
// counted it (SHF-6). Closed until asked for; the figures start as they are.
const { shift } = defineProps<{ shift: Overlaid<Shift> }>()

const { t } = useI18n()
const notice = useNotice()

const editing = ref(false)
const form = reactive({ opening: '', counted: '' })
const invalid = ref<{ opening?: true, counted?: true }>({})
const error = ref<string | null>(null)
const submitting = ref(false)

const counted = computed(() => shift.closingCashMinor !== null)

const open = () => {
  form.opening = toMoneyText(shift.openingCashMinor)
  form.counted = toMoneyText(shift.closingCashMinor)
  invalid.value = {}
  error.value = null
  editing.value = true
}

const submit = async () => {
  const opening = MoneyTextSchema.safeParse(form.opening)
  const closing = MoneyTextSchema.safeParse(form.counted)
  const openingMinor = opening.success ? opening.data : null
  const closingMinor = closing.success ? closing.data : null
  invalid.value = {
    ...(openingMinor === null ? { opening: true } : {}),
    ...(counted.value && closingMinor === null ? { counted: true } : {}),
  }
  if (openingMinor === null || (counted.value && closingMinor === null)) return
  error.value = null
  submitting.value = true
  try {
    await shiftService.correct(shift.id, {
      openingCashMinor: openingMinor,
      ...(counted.value && closingMinor !== null ? { closingCashMinor: closingMinor } : {}),
    })
    editing.value = false
    notice.notify('success', t('reports.shifts.correction.saved'))
  } catch (e) {
    error.value = serviceErrorMessage(e)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="print:hidden">
    <AppButton
      v-if="!editing"
      variant="link"
      class="text-sm"
      @click="open"
    >
      {{ t('reports.shifts.correction.open') }}
    </AppButton>
    <form
      v-else
      class="space-y-2 rounded-lg bg-surface-muted p-3"
      novalidate
      @submit.prevent="submit"
    >
      <div class="flex flex-wrap items-end gap-3">
        <FormField
          :label="t('reports.shifts.correction.opening')"
          :error="invalid.opening ? t('shift.cashInvalid') : null"
        >
          <AppInput
            v-model="form.opening"
            inputmode="decimal"
            class="w-36"
            :invalid="invalid.opening"
          />
        </FormField>
        <FormField
          v-if="counted"
          :label="t('reports.shifts.correction.counted')"
          :error="invalid.counted ? t('shift.cashInvalid') : null"
        >
          <AppInput
            v-model="form.counted"
            inputmode="decimal"
            class="w-36"
            :invalid="invalid.counted"
          />
        </FormField>
        <AppButton
          type="submit"
          :disabled="submitting"
        >
          {{ t('reports.shifts.correction.save') }}
        </AppButton>
        <AppButton
          variant="secondary"
          @click="editing = false"
        >
          {{ t('reports.shifts.correction.cancel') }}
        </AppButton>
      </div>
      <ErrorAlert v-if="error">
        {{ error }}
      </ErrorAlert>
    </form>
  </div>
</template>
