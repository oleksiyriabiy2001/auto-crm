<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { createsCategoryCycle } from '@auto-crm/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import AppSelect from '@/shared/components/AppSelect.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import PendingBadge from '@/shared/components/PendingBadge.vue'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { serviceErrorMessage } from '@/shared/labels'
import type { CategoryView } from '@/shared/services/category.service'
import { categoryService } from '@/shared/services/category.service'

// INV-6: admins create, rename, move, delete and restore categories (the route
// checks the role). Products and subcategories keep pointing at a deleted
// category, so a restore brings the tree back.
const { t } = useI18n()

const live = useLiveQuery(() => categoryService.list())
const deleted = useLiveQuery(() => categoryService.listDeleted())

const newName = ref('')
const newParentId = ref<Id | null>(null)
const editing = ref<{ id: Id, name: string, parentId: Id | null } | null>(null)
const error = ref<string | null>(null)
const busy = ref(false)
// Which form was submitted with a blank name.
const nameMissing = ref<'new' | 'edit' | null>(null)

const label = (category: CategoryView): string => category.path.join(' / ')

// Indent by depth, capped so a deep tree still fits a phone screen.
const indent = (category: CategoryView): string => `${Math.min(category.path.length - 1, 4) * 1.5}rem`

// Parents a category may move under: not itself and not one of its own
// subcategories.
const parentOptions = computed(() => {
  const all = live.data.value ?? []
  const id = editing.value?.id
  return id === undefined ? all : all.filter((option) => !createsCategoryCycle(all, id, option.id))
})

const run = async (action: () => Promise<unknown>): Promise<boolean> => {
  error.value = null
  busy.value = true
  try {
    await action()
    return true
  } catch (e) {
    error.value = serviceErrorMessage(e)
    return false
  } finally {
    busy.value = false
  }
}

const create = async () => {
  nameMissing.value = newName.value.trim() === '' ? 'new' : null
  if (nameMissing.value) return
  if (await run(() => categoryService.create({ name: newName.value, parentId: newParentId.value }))) {
    newName.value = ''
  }
}

const startEditing = (category: CategoryView) => {
  error.value = null
  nameMissing.value = null
  editing.value = { id: category.id, name: category.name, parentId: category.parentId }
}

const save = async () => {
  const draft = editing.value
  if (!draft) return
  nameMissing.value = draft.name.trim() === '' ? 'edit' : null
  if (nameMissing.value) return
  if (await run(() => categoryService.update(draft.id, { name: draft.name, parentId: draft.parentId }))) {
    editing.value = null
  }
}

const remove = async (category: CategoryView) => {
  if (window.confirm(t('categories.confirmDelete', { name: category.name }))) {
    await run(() => categoryService.delete(category.id))
  }
}

const restore = (category: CategoryView) => run(() => categoryService.restore(category.id))
</script>

<template>
  <section class="max-w-3xl space-y-4">
    <h1 class="text-2xl font-semibold">
      {{ t('categories.title') }}
    </h1>

    <form
      class="flex flex-wrap gap-2 rounded-xl bg-white p-4 ring-1 ring-gray-200"
      novalidate
      @submit.prevent="create"
    >
      <AppInput
        v-model="newName"
        :placeholder="t('categories.name')"
        :aria-label="t('categories.name')"
        :invalid="nameMissing === 'new'"
        class="min-w-48 flex-1"
      />
      <AppSelect
        v-model="newParentId"
        :aria-label="t('categories.parent')"
      >
        <option :value="null">
          {{ t('categories.topLevel') }}
        </option>
        <option
          v-for="option in live.data.value ?? []"
          :key="option.id"
          :value="option.id"
        >
          {{ label(option) }}
        </option>
      </AppSelect>
      <AppButton
        type="submit"
        :disabled="busy"
      >
        {{ t('categories.add') }}
      </AppButton>
      <p
        v-if="nameMissing === 'new'"
        class="w-full text-sm text-red-600"
        role="alert"
      >
        {{ t('categories.nameMissing') }}
      </p>
    </form>

    <ErrorAlert v-if="error || live.error.value">
      {{ error ?? serviceErrorMessage(live.error.value) }}
    </ErrorAlert>

    <p
      v-if="live.data.value?.length === 0"
      class="rounded-lg bg-white p-6 text-center text-gray-500 ring-1 ring-gray-200"
    >
      {{ t('categories.empty') }}
    </p>
    <ul
      v-else
      class="divide-y divide-gray-100 rounded-xl bg-white ring-1 ring-gray-200"
    >
      <li
        v-for="category in live.data.value ?? []"
        :key="category.id"
        class="px-4 py-2"
      >
        <form
          v-if="editing?.id === category.id"
          class="flex flex-wrap gap-2"
          novalidate
          @submit.prevent="save"
        >
          <AppInput
            v-model="editing.name"
            :aria-label="t('categories.name')"
            :invalid="nameMissing === 'edit'"
            class="min-w-48 flex-1"
          />
          <AppSelect
            v-model="editing.parentId"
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
              {{ label(option) }}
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
            @click="editing = null"
          >
            {{ t('categories.cancel') }}
          </AppButton>
          <p
            v-if="nameMissing === 'edit'"
            class="w-full text-sm text-red-600"
            role="alert"
          >
            {{ t('categories.nameMissing') }}
          </p>
        </form>
        <div
          v-else
          class="flex flex-wrap items-center gap-3"
          :style="{ paddingLeft: indent(category) }"
        >
          <span class="min-w-0 wrap-anywhere">{{ category.name }}</span>
          <PendingBadge v-if="category.pending" />
          <span class="ml-auto flex gap-3 text-sm">
            <AppButton
              variant="link"
              @click="startEditing(category)"
            >
              {{ t('categories.edit') }}
            </AppButton>
            <AppButton
              variant="dangerLink"
              :disabled="busy"
              @click="remove(category)"
            >
              {{ t('categories.delete') }}
            </AppButton>
          </span>
        </div>
      </li>
    </ul>

    <template v-if="deleted.data.value?.length">
      <h2 class="pt-2 font-semibold">
        {{ t('categories.deleted') }}
      </h2>
      <ul class="divide-y divide-gray-100 rounded-xl bg-white ring-1 ring-gray-200">
        <li
          v-for="category in deleted.data.value"
          :key="category.id"
          class="flex flex-wrap items-center gap-3 px-4 py-2 text-gray-600"
        >
          <span class="min-w-0 wrap-anywhere">{{ label(category) }}</span>
          <PendingBadge v-if="category.pending" />
          <AppButton
            variant="link"
            class="ml-auto text-sm"
            :disabled="busy"
            @click="restore(category)"
          >
            {{ t('categories.restore') }}
          </AppButton>
        </li>
      </ul>
    </template>
  </section>
</template>
