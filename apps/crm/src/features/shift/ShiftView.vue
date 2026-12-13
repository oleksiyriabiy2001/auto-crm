<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import CashEntryForm from './components/CashEntryForm.vue'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import AppSelect from '@/shared/components/AppSelect.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import FormField from '@/shared/components/FormField.vue'
import PendingBadge from '@/shared/components/PendingBadge.vue'
import { useCan } from '@/shared/composables/useCan'
import { useConfirm } from '@/shared/composables/useConfirm'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { useSaleContext } from '@/shared/composables/useSaleContext'
import { formatTime } from '@/shared/utils/format'
import { serviceErrorMessage } from '@/shared/utils/labels'
import { MoneyTextSchema } from '@/shared/utils/number-text'
import { shiftService } from '@/shared/services/shift.service'
import { useRegisterStore } from '@/shared/stores/register.store'

// The device's register and its shift today: open it with the cash in the
// drawer, record cash put in or taken out, close it with the cash counted.
// This computer may print a slip after each sale and return (SHF-7). The seller never sees what the count
// should be; only admins see that, in the shift report.
const { t } = useI18n()
const can = useCan()
const confirm = useConfirm()
const register = useRegisterStore()
const registers = useLiveQuery(() => shiftService.registers())
const context = useSaleContext()

const cash = ref('')
const invalid = ref(false)
const error = ref<string | null>(null)
const submitting = ref(false)

const registerOptions = computed(() => registers.data.value ?? [])
const shift = computed(() => context.value?.shift ?? null)
const state = computed(() => context.value?.state ?? 'notOpened')
const cashLabel = computed(() => (state.value === 'open' ? t('shift.closingCash') : t('shift.openingCash')))
const openedAt = computed(() => (shift.value ? formatTime(shift.value.openedAt) : ''))
const closedAt = computed(() => (shift.value?.closedAt ? formatTime(shift.value.closedAt) : ''))

const parseCash = (): number | null => {
  const parsed = MoneyTextSchema.safeParse(cash.value)
  invalid.value = !parsed.success || parsed.data === null
  return parsed.success ? parsed.data : null
}

const run = async (work: () => Promise<unknown>) => {
  error.value = null
  submitting.value = true
  try {
    await work()
    cash.value = ''
  } catch (e) {
    error.value = serviceErrorMessage(e)
  } finally {
    submitting.value = false
  }
}

const submit = async () => {
  const amount = parseCash()
  const registerId = context.value?.register?.id
  if (amount === null || !registerId) return
  if (state.value === 'open' && shift.value) {
    const id = shift.value.id
    if (await confirm({ message: t('shift.confirmClose'), confirmLabel: t('shift.close') })) {
      await run(() => shiftService.closeShift(id, amount))
    }
    return
  }
  await run(() => shiftService.openShift(registerId, amount))
}
</script>

<template>
  <section class="max-w-xl space-y-4">
    <div class="flex flex-wrap items-center gap-3">
      <h1 class="text-2xl font-bold tracking-tight">
        {{ t('shift.title') }}
      </h1>
      <PendingBadge v-if="shift?.pending" />
    </div>

    <p
      v-if="context === null"
      class="text-ink-subtle"
    >
      {{ t('shift.off') }}
    </p>
    <template v-else-if="context">
      <div
        v-if="registerOptions.length === 0"
        class="space-y-2"
      >
        <p class="text-ink-subtle">
          {{ t('shift.noRegisters') }}
        </p>
        <RouterLink
          v-if="can('manageRegisters')"
          :to="{ name: 'settings' }"
          class="
            font-medium text-accent underline
            hover:no-underline
          "
        >
          {{ t('shift.addRegisters') }}
        </RouterLink>
      </div>

      <template v-else>
        <FormField :label="t('shift.register')">
          <AppSelect
            :model-value="register.registerId"
            class="w-full"
            @update:model-value="(id: string | null) => id && register.choose(id)"
          >
            <option
              :value="null"
              disabled
            >
              {{ t('shift.chooseRegister') }}
            </option>
            <option
              v-for="option in registerOptions"
              :key="option.id"
              :value="option.id"
            >
              {{ option.name }}
            </option>
          </AppSelect>
        </FormField>

        <div
          v-if="context.register"
          class="space-y-3 rounded-xl bg-surface p-4 ring-1 ring-line"
        >
          <p
            v-if="state === 'open'"
            class="font-medium"
          >
            {{ t('shift.isOpen', { time: openedAt }) }}
          </p>
          <p
            v-else-if="state === 'closed'"
            class="font-medium"
          >
            {{ t('shift.isClosed', { time: closedAt }) }}
          </p>
          <p
            v-else
            class="text-ink-muted"
          >
            {{ t('shift.notOpened') }}
          </p>

          <form
            v-if="state !== 'closed'"
            class="flex flex-wrap items-end gap-3"
            novalidate
            @submit.prevent="submit"
          >
            <FormField
              :label="cashLabel"
              :error="invalid ? t('shift.cashInvalid') : null"
            >
              <AppInput
                v-model="cash"
                inputmode="decimal"
                class="w-40"
                :invalid="invalid"
              />
            </FormField>
            <AppButton
              type="submit"
              :disabled="submitting"
            >
              {{ state === 'open' ? t('shift.close') : t('shift.open') }}
            </AppButton>
          </form>
          <ErrorAlert v-if="error">
            {{ error }}
          </ErrorAlert>
        </div>
        <CashEntryForm
          v-if="state === 'open' && shift"
          :shift-id="shift.id"
        />
        <div class="space-y-1">
          <label class="flex items-center gap-2">
            <input
              :checked="register.printReceipts"
              type="checkbox"
              class="size-4"
              @change="register.setPrintReceipts(($event.target as HTMLInputElement).checked)"
            >
            {{ t('shift.printReceipts') }}
          </label>
          <p class="text-sm text-ink-muted">
            {{ t('shift.printHint') }}
          </p>
        </div>
      </template>
    </template>
  </section>
</template>
