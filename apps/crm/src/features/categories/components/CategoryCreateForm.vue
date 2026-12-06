<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import AppSelect from '@/shared/components/AppSelect.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { serviceErrorMessage } from '@/shared/utils/labels'
import type { CategoryView } from '@/shared/services/category.service'
import { categoryService } from '@/shared/services/category.service'

// A new category, at the top level or under any existing one.
const { categories } = defineProps<{ categories: readonly CategoryView[] }>()

const { t } = useI18n()

const form = reactive<{ name: string, parentId: Id | null }>({ name: '', parentId: null })
const nameMissing = ref(false)
const error = ref<string | null>(null)
const busy = ref(false)

const parentOptions = computed(() => categories.map((category) => ({ id: category.id, label: category.path.join(' / ') })))

const create = async () => {
  error.value = null
  nameMissing.value = form.name.trim() === ''
  if (nameMissing.value) return
  busy.value = true
  try {
    await categoryService.create({ ...form })
    form.name = ''
  } catch (e) {
    error.value = serviceErrorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <form
    class="flex flex-wrap gap-2 rounded-xl bg-white p-4 ring-1 ring-gray-200"
    novalidate
    @submit.prevent="create"
  >
    <AppInput
      v-model="form.name"
      :placeholder="t('categories.name')"
      :aria-label="t('categories.name')"
      :invalid="nameMissing"
      class="min-w-48 flex-1"
    />
    <AppSelect
      v-model="form.parentId"
      :aria-label="t('categories.parent')"
    >
      <option :value="null">
        {{ t('categories.topLevel') }}
      </option>
      <option
        v-for="option in parentOptions"
        :key="option.id"
        :value="option.id"
      >
        {{ option.label }}
      </option>
    </AppSelect>
    <AppButton
      type="submit"
      :disabled="busy"
    >
      {{ t('categories.add') }}
    </AppButton>
    <p
      v-if="nameMissing"
      class="w-full text-sm text-red-600"
      role="alert"
    >
      {{ t('categories.nameMissing') }}
    </p>
    <ErrorAlert
      v-if="error"
      class="w-full"
    >
      {{ error }}
    </ErrorAlert>
  </form>
</template>
