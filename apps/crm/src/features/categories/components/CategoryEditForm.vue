<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { createsCategoryCycle } from '@auto-crm/core'
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import AppSelect from '@/shared/components/AppSelect.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { serviceErrorMessage } from '@/shared/utils/labels'
import type { CategoryView } from '@/shared/services/category.service'
import { categoryService } from '@/shared/services/category.service'

// Renames a category or moves it, in place of its row. `done` fires once it
// is saved or cancelled.
const { category, categories } = defineProps<{
  category: CategoryView
  categories: readonly CategoryView[]
}>()
const emit = defineEmits<{ done: [] }>()

const { t } = useI18n()

// A copy, so the row shows the saved name until this is saved.
const form = reactive<{ name: string, parentId: Id | null }>({ name: category.name, parentId: category.parentId })
const nameMissing = ref(false)
const error = ref<string | null>(null)
const busy = ref(false)

// Not itself and not one of its own subcategories.
const parentOptions = computed(() => categories
  .filter((option) => !createsCategoryCycle(categories, category.id, option.id))
  .map((option) => ({ id: option.id, label: option.path.join(' / ') })))

const save = async () => {
  error.value = null
  nameMissing.value = form.name.trim() === ''
  if (nameMissing.value) return
  busy.value = true
  try {
    await categoryService.update(category.id, { ...form })
    emit('done')
  } catch (e) {
    error.value = serviceErrorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <form
    class="flex flex-wrap gap-2"
    novalidate
    @submit.prevent="save"
  >
    <AppInput
      v-model="form.name"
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
      {{ t('categories.save') }}
    </AppButton>
    <AppButton
      variant="secondary"
      @click="emit('done')"
    >
      {{ t('categories.cancel') }}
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
