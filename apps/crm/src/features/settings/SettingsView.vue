<script setup lang="ts">
import type { ShopSettingsFields } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import type { SettingsForm } from './settings.schema'
import RegistersSection from './components/RegistersSection.vue'
import { invalidFields, SettingsFormSchema } from './settings.schema'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import FormField from '@/shared/components/FormField.vue'
import PendingBadge from '@/shared/components/PendingBadge.vue'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { useNotice } from '@/shared/composables/useNotice'
import { serviceErrorMessage } from '@/shared/utils/labels'
import { toQuantityText } from '@/shared/utils/number-text'
import { settingsService } from '@/shared/services/settings.service'

// SET-1 (admins and super admins; the route checks the role): the shop's
// details, printed on reports and later on receipts, and the default
// low-stock threshold.
const { t } = useI18n()
const notice = useNotice()
const settings = useLiveQuery(() => settingsService.get())

const form = reactive<SettingsForm>({
  displayName: '',
  legalName: '',
  taxId: '',
  iban: '',
  address: '',
  phone: '',
  email: '',
  defaultMinStock: '',
  shiftsEnabled: false,
})
// The fields that failed validation, replaced on every submit.
const invalid = ref<Partial<Record<string, true>>>({})
const error = ref<string | null>(null)
const submitting = ref(false)
const filled = ref(false)
const formEl = useTemplateRef<HTMLFormElement>('form-element')

// The form showing stored values: what the service holds, or just saved.
const fill = (values: ShopSettingsFields) => {
  Object.assign(form, {
    displayName: values.displayName,
    legalName: values.legalName ?? '',
    taxId: values.taxId ?? '',
    iban: values.iban ?? '',
    address: values.address ?? '',
    phone: values.phone ?? '',
    email: values.email ?? '',
    defaultMinStock: toQuantityText(values.defaultMinStock),
    shiftsEnabled: values.shiftsEnabled,
  } satisfies SettingsForm)
}

// Filled once, when the row first arrives (on a new device that is after the
// first sync), so a later sync never overwrites what the user is typing.
watch(() => settings.data.value, (row) => {
  if (!row || filled.value) return
  fill(row)
  filled.value = true
}, { immediate: true })

const pending = computed(() => settings.data.value?.pending ?? false)
const loadError = computed(() => (settings.error.value ? serviceErrorMessage(settings.error.value) : null))
const errors = computed(() => ({
  displayName: invalid.value.displayName ? t('settings.validation.displayName') : null,
  taxId: invalid.value.taxId ? t('settings.validation.taxId') : null,
  iban: invalid.value.iban ? t('settings.validation.iban') : null,
  email: invalid.value.email ? t('settings.validation.email') : null,
  defaultMinStock: invalid.value.defaultMinStock ? t('settings.validation.quantity') : null,
}))

const submit = async () => {
  error.value = null
  const parsed = SettingsFormSchema.safeParse(form)
  invalid.value = parsed.success ? {} : invalidFields(parsed.error)
  if (!parsed.success) {
    // The field's label holds the error, so a screen reader reads both.
    await nextTick()
    formEl.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }

  submitting.value = true
  try {
    await settingsService.update(parsed.data)
    // As stored: an IBAN typed with spaces or in lower case shows compact.
    fill(parsed.data)
    notice.notify('success', t('settings.saved'))
  } catch (e) {
    error.value = serviceErrorMessage(e)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <section class="max-w-2xl space-y-4">
    <div class="flex flex-wrap items-center gap-3">
      <h1 class="text-2xl font-bold tracking-tight">
        {{ t('settings.title') }}
      </h1>
      <PendingBadge v-if="pending" />
    </div>

    <ErrorAlert v-if="loadError">
      {{ loadError }}
    </ErrorAlert>
    <p
      v-else-if="!filled"
      class="text-ink-subtle"
    >
      {{ t('settings.waiting') }}
    </p>

    <form
      v-else
      ref="form-element"
      class="space-y-6 rounded-xl bg-surface p-4 ring-1 ring-line"
      novalidate
      @submit.prevent="submit"
    >
      <fieldset class="space-y-4">
        <legend class="mb-1 font-semibold">
          {{ t('settings.shop.title') }}
        </legend>
        <p class="text-sm text-ink-muted">
          {{ t('settings.shop.hint') }}
        </p>
        <FormField
          :label="t('settings.fields.displayName')"
          :error="errors.displayName"
        >
          <AppInput
            v-model="form.displayName"
            class="w-full"
            :invalid="invalid.displayName"
          />
        </FormField>
        <FormField :label="t('settings.fields.legalName')">
          <AppInput
            v-model="form.legalName"
            class="w-full"
            :placeholder="t('settings.placeholders.legalName')"
          />
        </FormField>
        <div
          class="
            grid gap-4
            sm:grid-cols-2
          "
        >
          <FormField
            :label="t('settings.fields.taxId')"
            :error="errors.taxId"
          >
            <AppInput
              v-model="form.taxId"
              inputmode="numeric"
              class="w-full"
              :invalid="invalid.taxId"
            />
          </FormField>
          <FormField
            :label="t('settings.fields.iban')"
            :error="errors.iban"
          >
            <AppInput
              v-model="form.iban"
              class="w-full"
              :invalid="invalid.iban"
            />
          </FormField>
        </div>
        <FormField :label="t('settings.fields.address')">
          <AppInput
            v-model="form.address"
            class="w-full"
          />
        </FormField>
        <div
          class="
            grid gap-4
            sm:grid-cols-2
          "
        >
          <FormField :label="t('settings.fields.phone')">
            <AppInput
              v-model="form.phone"
              type="tel"
              class="w-full"
            />
          </FormField>
          <FormField
            :label="t('settings.fields.email')"
            :error="errors.email"
          >
            <AppInput
              v-model="form.email"
              type="email"
              class="w-full"
              :invalid="invalid.email"
            />
          </FormField>
        </div>
      </fieldset>

      <fieldset class="space-y-4">
        <legend class="mb-1 font-semibold">
          {{ t('settings.stock.title') }}
        </legend>
        <p class="text-sm text-ink-muted">
          {{ t('settings.stock.hint') }}
        </p>
        <FormField
          :label="t('settings.fields.defaultMinStock')"
          :error="errors.defaultMinStock"
        >
          <AppInput
            v-model="form.defaultMinStock"
            inputmode="decimal"
            class="
              w-full
              sm:w-48
            "
            :invalid="invalid.defaultMinStock"
          />
        </FormField>
      </fieldset>

      <fieldset class="space-y-3">
        <legend class="mb-1 font-semibold">
          {{ t('settings.shifts.title') }}
        </legend>
        <p class="text-sm text-ink-muted">
          {{ t('settings.shifts.hint') }}
        </p>
        <label class="flex items-center gap-2">
          <input
            v-model="form.shiftsEnabled"
            type="checkbox"
            class="size-4"
          >
          {{ t('settings.fields.shiftsEnabled') }}
        </label>
      </fieldset>

      <ErrorAlert v-if="error">
        {{ error }}
      </ErrorAlert>

      <AppButton
        type="submit"
        :disabled="submitting"
      >
        {{ t('settings.save') }}
      </AppButton>
    </form>

    <RegistersSection v-if="filled" />
  </section>
</template>
