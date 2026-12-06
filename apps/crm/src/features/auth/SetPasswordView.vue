<script setup lang="ts">
import { computed, reactive, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import { authErrorMessage } from './auth.labels'
import { invalidFields, MIN_PASSWORD_LENGTH, NewPasswordFormSchema } from './auth.schema'
import AuthCard from './components/AuthCard.vue'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import FormField from '@/shared/components/FormField.vue'
import { authService } from '@/shared/services/auth.service'
import { useSessionStore } from '@/shared/stores/session.store'

// Opened from the reset email: the link signs the user in, so a missing
// session means the link was invalid or has expired.
const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()

const form = reactive({ password: '', confirm: '' })
// The fields that failed validation, replaced on every submit.
const invalid = shallowRef<Partial<Record<string, true>>>({})
const error = shallowRef<string | null>(null)
const submitting = shallowRef(false)

const passwordError = computed(() => (invalid.value.password ? t('auth.validation.passwordTooShort', { min: MIN_PASSWORD_LENGTH }) : null))
const confirmError = computed(() => (invalid.value.confirm ? t('auth.validation.passwordsDiffer') : null))

const submit = async () => {
  error.value = null
  const parsed = NewPasswordFormSchema.safeParse(form)
  invalid.value = parsed.success ? {} : invalidFields(parsed.error)
  if (!parsed.success) return

  submitting.value = true
  try {
    await authService.updatePassword(parsed.data.password)
    await router.replace({ name: 'products' })
  } catch (e) {
    error.value = authErrorMessage(e)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <AuthCard :title="t('auth.setPassword.title')">
    <template v-if="!session.isSignedIn">
      <ErrorAlert>
        {{ t('auth.setPassword.linkInvalid') }}
      </ErrorAlert>
      <AppButton
        variant="link"
        class="mt-4 block text-center text-sm"
        :to="{ name: 'forgot-password' }"
      >
        {{ t('auth.setPassword.requestNew') }}
      </AppButton>
    </template>

    <form
      v-else
      class="space-y-4"
      novalidate
      @submit.prevent="submit"
    >
      <FormField
        :label="t('auth.setPassword.password')"
        :error="passwordError"
      >
        <AppInput
          v-model="form.password"
          type="password"
          autocomplete="new-password"
          class="w-full"
          :invalid="invalid.password"
        />
      </FormField>

      <FormField
        :label="t('auth.setPassword.confirm')"
        :error="confirmError"
      >
        <AppInput
          v-model="form.confirm"
          type="password"
          autocomplete="new-password"
          class="w-full"
          :invalid="invalid.confirm"
        />
      </FormField>

      <ErrorAlert v-if="error">
        {{ error }}
      </ErrorAlert>

      <AppButton
        type="submit"
        class="w-full"
        :disabled="submitting"
      >
        {{ t('auth.setPassword.submit') }}
      </AppButton>
    </form>
  </AuthCard>
</template>
