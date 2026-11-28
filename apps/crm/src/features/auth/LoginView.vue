<script setup lang="ts">
import { ref } from 'vue'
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

const email = ref('')
const password = ref('')
const invalid = ref<Partial<Record<string, true>>>({})
const error = ref<string | null>(null)
const submitting = ref(false)

const submit = async () => {
  error.value = null
  const form = LoginFormSchema.safeParse({ email: email.value.trim(), password: password.value })
  invalid.value = form.success ? {} : invalidFields(form.error)
  if (!form.success) return

  submitting.value = true
  try {
    await session.signIn(form.data.email, form.data.password)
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
        :error="invalid.email && t('auth.validation.email')"
      >
        <AppInput
          v-model="email"
          type="email"
          autocomplete="username"
          class="w-full"
          :invalid="invalid.email"
        />
      </FormField>

      <FormField
        :label="t('auth.login.password')"
        :error="invalid.password && t('auth.validation.passwordRequired')"
      >
        <AppInput
          v-model="password"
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
        {{ submitting ? t('auth.login.submitting') : t('auth.login.submit') }}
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
