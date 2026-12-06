<script setup lang="ts">
import type { AuditLogEntry, Id } from '@auto-crm/core'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import { filterAuditLog } from './audit-filter'
import { actionLabel, changeRows } from './audit.labels'
import AuditEntry from './components/AuditEntry.vue'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import AppSelect from '@/shared/components/AppSelect.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { serviceErrorMessage } from '@/shared/utils/labels'
import { auditLogService } from '@/shared/services/audit-log.service'
import { categoryService } from '@/shared/services/category.service'

// AUD-1: who changed which product and how, deletes and restores, and stock
// adjustments, newest first. Admins only (the route checks the role). The log
// only grows, so it shows a page at a time.
const PAGE_SIZE = 100
const ACTIONS: AuditLogEntry['action'][] = ['update', 'delete', 'restore', 'adjustment']

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const items = useLiveQuery(() => auditLogService.list())
const categories = useLiveQuery(() => categoryService.list())
const deletedCategories = useLiveQuery(() => categoryService.listDeleted())

// The controls edit it in place; the product comes from the page address.
const filter = reactive<{ action: AuditLogEntry['action'] | null, search: string }>({ action: null, search: '' })
const productId = computed<Id | null>(() => (typeof route.query.product === 'string' ? route.query.product : null))
const limit = ref(PAGE_SIZE)

const categoryPaths = computed(() => new Map(
  [...(categories.data.value ?? []), ...(deletedCategories.data.value ?? [])]
    .map((category) => [category.id, category.path.join(' / ')]),
))
const categoryLabel = (id: Id): string => categoryPaths.value.get(id) ?? t('audit.values.deletedCategory')

const filtered = computed(() => filterAuditLog(items.data.value ?? [], { ...filter, productId: productId.value }))
const visible = computed(() => filtered.value.slice(0, limit.value).map((item) => ({ item, rows: changeRows(item, categoryLabel) })))

// The product the "history" link chose, by name when the device has it.
const onlyProduct = computed(() => {
  if (productId.value === null) return null
  const name = (items.data.value ?? []).find((item) => item.productId === productId.value)?.productName
  return name ? t('audit.onlyProduct', { name }) : t('audit.onlySelectedProduct')
})

const loadError = computed(() => (items.error.value ? serviceErrorMessage(items.error.value) : null))
const emptyMessage = computed(() => (items.data.value?.length === 0 ? t('audit.empty') : t('audit.noMatches')))

// A new filter starts again from the first page.
watch([() => filter.action, () => filter.search, productId], () => {
  limit.value = PAGE_SIZE
})

const showAllProducts = () => router.replace({ name: 'audit' })
</script>

<template>
  <section class="max-w-4xl space-y-4">
    <h1 class="text-2xl font-semibold">
      {{ t('audit.title') }}
    </h1>
    <p class="text-sm text-gray-600">
      {{ t('audit.hint') }}
    </p>

    <div class="flex flex-wrap items-end gap-3">
      <label class="min-w-56 flex-1">
        <span class="sr-only">{{ t('audit.search') }}</span>
        <AppInput
          v-model="filter.search"
          type="search"
          :placeholder="t('audit.search')"
          class="w-full"
        />
      </label>
      <label class="max-w-full min-w-0">
        <span class="sr-only">{{ t('audit.action') }}</span>
        <AppSelect v-model="filter.action">
          <option :value="null">
            {{ t('audit.allActions') }}
          </option>
          <option
            v-for="option in ACTIONS"
            :key="option"
            :value="option"
          >
            {{ actionLabel(option) }}
          </option>
        </AppSelect>
      </label>
    </div>

    <p
      v-if="onlyProduct"
      class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
    >
      <span class="min-w-0 wrap-anywhere">{{ onlyProduct }}</span>
      <AppButton
        variant="link"
        @click="showAllProducts"
      >
        {{ t('audit.allProducts') }}
      </AppButton>
    </p>

    <ErrorAlert v-if="loadError">
      {{ loadError }}
    </ErrorAlert>
    <p
      v-else-if="items.data.value === undefined"
      class="text-gray-500"
    >
      {{ t('audit.loading') }}
    </p>
    <p
      v-else-if="filtered.length === 0"
      class="rounded-lg bg-white p-6 text-center text-gray-500 ring-1 ring-gray-200"
    >
      {{ emptyMessage }}
    </p>

    <template v-else>
      <ul class="space-y-2">
        <AuditEntry
          v-for="{ item, rows } in visible"
          :key="item.entry.id"
          :item="item"
          :rows="rows"
        />
      </ul>
      <AppButton
        v-if="filtered.length > visible.length"
        variant="secondary"
        @click="limit += PAGE_SIZE"
      >
        {{ t('audit.showMore') }}
      </AppButton>
    </template>
  </section>
</template>
