<script setup lang="ts">
import { ref } from 'vue'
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

const password = ref('')
const confirm = ref('')
const invalid = ref<Partial<Record<string, true>>>({})
const error = ref<string | null>(null)
const submitting = ref(false)

const submit = async () => {
  error.value = null
  const form = NewPasswordFormSchema.safeParse({ password: password.value, confirm: confirm.value })
  invalid.value = form.success ? {} : invalidFields(form.error)
  if (!form.success) return

  submitting.value = true
  try {
    await authService.updatePassword(form.data.password)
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
        :error="invalid.password && t('auth.validation.passwordTooShort', { min: MIN_PASSWORD_LENGTH })"
      >
        <AppInput
          v-model="password"
          type="password"
          autocomplete="new-password"
          class="w-full"
          :invalid="invalid.password"
        />
      </FormField>

      <FormField
        :label="t('auth.setPassword.confirm')"
        :error="invalid.confirm && t('auth.validation.passwordsDiffer')"
      >
        <AppInput
          v-model="confirm"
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
