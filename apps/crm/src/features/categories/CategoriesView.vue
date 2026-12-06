<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import CategoryCreateForm from './components/CategoryCreateForm.vue'
import CategoryEditForm from './components/CategoryEditForm.vue'
import AppButton from '@/shared/components/AppButton.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import PendingBadge from '@/shared/components/PendingBadge.vue'
import { useConfirm } from '@/shared/composables/useConfirm'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { useNotice } from '@/shared/composables/useNotice'
import { serviceErrorMessage } from '@/shared/utils/labels'
import type { CategoryView } from '@/shared/services/category.service'
import { categoryService } from '@/shared/services/category.service'

// INV-6: admins create, rename, move, delete and restore categories (the route
// checks the role). Products and subcategories keep pointing at a deleted
// category, so a restore brings the tree back.
const { t } = useI18n()
const confirm = useConfirm()
const notice = useNotice()

const live = useLiveQuery(() => categoryService.list())
const deleted = useLiveQuery(() => categoryService.listDeleted())

const categories = computed(() => live.data.value ?? [])
// Indented by depth, capped so a deep tree still fits a phone screen.
const rows = computed(() => categories.value.map((category) => ({
  category,
  indent: `${Math.min(category.path.length - 1, 4) * 1.5}rem`,
})))
const deletedRows = computed(() => (deleted.data.value ?? []).map((category) => ({ category, label: category.path.join(' / ') })))

// The category whose row shows the edit form.
const editingId = ref<Id | null>(null)
const error = ref<string | null>(null)
const busy = ref(false)
const shownError = computed(() => error.value ?? (live.error.value ? serviceErrorMessage(live.error.value) : null))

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

const startEditing = (category: CategoryView) => {
  error.value = null
  editingId.value = category.id
}

const remove = async (category: CategoryView) => {
  const confirmed = await confirm({ message: t('categories.confirmDelete', { name: category.name }), confirmLabel: t('categories.delete'), destructive: true })
  // The row moves to the deleted list further down, so say so.
  if (confirmed && await run(() => categoryService.delete(category.id))) {
    notice.notify('success', t('categories.deletedNotice', { name: category.name }))
  }
}

const restore = async (category: CategoryView) => {
  if (await run(() => categoryService.restore(category.id))) {
    notice.notify('success', t('categories.restoredNotice', { name: category.name }))
  }
}
</script>

<template>
  <section class="max-w-3xl space-y-4">
    <h1 class="text-2xl font-bold tracking-tight">
      {{ t('categories.title') }}
    </h1>

    <CategoryCreateForm :categories="categories" />

    <ErrorAlert v-if="shownError">
      {{ shownError }}
    </ErrorAlert>

    <p
      v-if="live.data.value?.length === 0"
      class="rounded-lg bg-surface p-6 text-center text-ink-subtle ring-1 ring-line"
    >
      {{ t('categories.empty') }}
    </p>
    <ul
      v-else
      class="divide-y divide-line-soft rounded-xl bg-surface ring-1 ring-line"
    >
      <li
        v-for="{ category, indent } in rows"
        :key="category.id"
        class="px-4 py-2"
      >
        <CategoryEditForm
          v-if="editingId === category.id"
          :category="category"
          :categories="categories"
          @done="editingId = null"
        />
        <div
          v-else
          class="flex flex-wrap items-center gap-3"
          :style="{ paddingLeft: indent }"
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

    <template v-if="deletedRows.length > 0">
      <h2 class="pt-2 font-semibold">
        {{ t('categories.deleted') }}
      </h2>
      <ul class="divide-y divide-line-soft rounded-xl bg-surface ring-1 ring-line">
        <li
          v-for="{ category, label } in deletedRows"
          :key="category.id"
          class="flex flex-wrap items-center gap-3 px-4 py-2 text-ink-muted"
        >
          <span class="min-w-0 wrap-anywhere">{{ label }}</span>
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
