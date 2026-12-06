<script setup lang="ts">
import { computed, reactive, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import { authErrorMessage } from './auth.labels'
import { invalidFields, LoginFormSchema } from './auth.schema'
import AuthCard from './components/AuthCard.vue'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import FormField from '@/shared/components/FormField.vue'
import { useSessionStore } from '@/shared/stores/session.store'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const form = reactive({ email: '', password: '' })
// The fields that failed validation, replaced on every submit.
const invalid = shallowRef<Partial<Record<string, true>>>({})
const error = shallowRef<string | null>(null)
const submitting = shallowRef(false)

const emailError = computed(() => (invalid.value.email ? t('auth.validation.email') : null))
const passwordError = computed(() => (invalid.value.password ? t('auth.validation.passwordRequired') : null))
const submitLabel = computed(() => (submitting.value ? t('auth.login.submitting') : t('auth.login.submit')))

const submit = async () => {
  error.value = null
  const parsed = LoginFormSchema.safeParse({ ...form, email: form.email.trim() })
  invalid.value = parsed.success ? {} : invalidFields(parsed.error)
  if (!parsed.success) return

  submitting.value = true
  try {
    await session.signIn(parsed.data.email, parsed.data.password)
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    await router.replace(redirect)
  } catch (e) {
    error.value = authErrorMessage(e)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <AuthCard :title="t('auth.login.title')">
    <form
      class="space-y-4"
      novalidate
      @submit.prevent="submit"
    >
      <FormField
        :label="t('auth.login.email')"
        :error="emailError"
      >
        <AppInput
          v-model="form.email"
          type="email"
          autocomplete="username"
          class="w-full"
          :invalid="invalid.email"
        />
      </FormField>

      <FormField
        :label="t('auth.login.password')"
        :error="passwordError"
      >
        <AppInput
          v-model="form.password"
          type="password"
          autocomplete="current-password"
          class="w-full"
          :invalid="invalid.password"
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
        {{ submitLabel }}
      </AppButton>

      <AppButton
        variant="link"
        class="block text-center text-sm"
        :to="{ name: 'forgot-password' }"
      >
        {{ t('auth.login.forgotPassword') }}
      </AppButton>
    </form>
  </AuthCard>
</template>
