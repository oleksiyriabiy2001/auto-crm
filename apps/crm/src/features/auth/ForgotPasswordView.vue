<script setup lang="ts">
import { computed, reactive, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'

import { authErrorMessage } from './auth.labels'
import { EmailSchema } from './auth.schema'
import AuthCard from './components/AuthCard.vue'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import FormField from '@/shared/components/FormField.vue'
import { authService } from '@/shared/services/auth.service'

const { t } = useI18n()

const form = reactive({ email: '' })
const invalid = shallowRef(false)
const error = shallowRef<string | null>(null)
const submitting = shallowRef(false)
const sent = shallowRef(false)

const emailError = computed(() => (invalid.value ? t('auth.validation.email') : null))

const submit = async () => {
  error.value = null
  const parsed = EmailSchema.safeParse(form.email.trim())
  invalid.value = !parsed.success
  if (!parsed.success) return

  submitting.value = true
  try {
    await authService.requestPasswordReset(parsed.data)
    // The same message whether or not the account exists, so the form
    // cannot be used to find out who has an account.
    sent.value = true
  } catch (e) {
    error.value = authErrorMessage(e)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <AuthCard :title="t('auth.forgot.title')">
    <p
      v-if="sent"
      class="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800"
      role="status"
    >
      {{ t('auth.forgot.sent') }}
    </p>

    <form
      v-else
      class="space-y-4"
      novalidate
      @submit.prevent="submit"
    >
      <p class="text-sm text-gray-600">
        {{ t('auth.forgot.hint') }}
      </p>

      <FormField
        :label="t('auth.login.email')"
        :error="emailError"
      >
        <AppInput
          v-model="form.email"
          type="email"
          autocomplete="username"
          class="w-full"
          :invalid="invalid"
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
        {{ t('auth.forgot.submit') }}
      </AppButton>
    </form>

    <AppButton
      variant="link"
      class="mt-4 block text-center text-sm"
      :to="{ name: 'login' }"
    >
      {{ t('auth.forgot.backToLogin') }}
    </AppButton>
  </AuthCard>
</template>
