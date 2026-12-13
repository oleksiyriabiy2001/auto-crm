<script setup lang="ts">
import type { CashEntryKind, Id } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import FormField from '@/shared/components/FormField.vue'
import SegmentedControl from '@/shared/components/SegmentedControl.vue'
import { useNotice } from '@/shared/composables/useNotice'
import { formatMoney } from '@/shared/utils/format'
import { serviceErrorMessage } from '@/shared/utils/labels'
import { MoneyTextSchema } from '@/shared/utils/number-text'
import { shiftService } from '@/shared/services/shift.service'

// Cash put into the open shift's drawer (change brought in) or taken out of it
// (a supplier paid, cash taken to the bank), with why. Anyone at the register
// records it; it counts in the cash the drawer should hold.
const { shiftId } = defineProps<{ shiftId: Id }>()

const { t } = useI18n()
const notice = useNotice()

const form = reactive<{ kind: CashEntryKind, amount: string, note: string }>({ kind: 'out', amount: '', note: '' })
const invalid = ref<{ amount?: true, note?: true }>({})
const error = ref<string | null>(null)
const submitting = ref(false)

const kinds = computed(() => [
  { value: 'in' as const, label: t('shift.cash.in') },
  { value: 'out' as const, label: t('shift.cash.out') },
])

const submit = async () => {
  const amount = MoneyTextSchema.safeParse(form.amount)
  const amountMinor = amount.success && amount.data !== null && amount.data > 0 ? amount.data : null
  const note = form.note.trim()
  invalid.value = {
    ...(amountMinor === null ? { amount: true } : {}),
    ...(note === '' ? { note: true } : {}),
  }
  if (amountMinor === null || note === '') return
  error.value = null
  submitting.value = true
  try {
    await shiftService.recordCash(shiftId, { kind: form.kind, amountMinor, note })
    const recorded = { amount: formatMoney(amountMinor, 'UAH') }
    notice.notify('success', form.kind === 'in' ? t('shift.cash.recordedIn', recorded) : t('shift.cash.recordedOut', recorded))
    form.amount = ''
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
    class="space-y-3 rounded-xl bg-surface p-4 ring-1 ring-line"
    novalidate
    @submit.prevent="submit"
  >
    <h2 class="font-semibold">
      {{ t('shift.cash.title') }}
    </h2>
    <SegmentedControl
      v-model="form.kind"
      :options="kinds"
      :label="t('shift.cash.kind')"
    />
    <div class="flex flex-wrap items-start gap-3">
      <FormField
        :label="t('shift.cash.amount')"
        :error="invalid.amount ? t('shift.cash.amountInvalid') : null"
      >
        <AppInput
          v-model="form.amount"
          inputmode="decimal"
          class="w-36"
          :invalid="invalid.amount"
        />
      </FormField>
      <FormField
        class="min-w-48 flex-1"
        :label="t('shift.cash.note')"
        :error="invalid.note ? t('shift.cash.noteRequired') : null"
      >
        <AppInput
          v-model="form.note"
          class="w-full"
          :placeholder="t('shift.cash.notePlaceholder')"
          :invalid="invalid.note"
        />
      </FormField>
    </div>
    <AppButton
      type="submit"
      :disabled="submitting"
    >
      {{ t('shift.cash.record') }}
    </AppButton>
    <ErrorAlert v-if="error">
      {{ error }}
    </ErrorAlert>
  </form>
</template>
