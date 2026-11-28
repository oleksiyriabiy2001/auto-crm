<script setup lang="ts">
import type { AuditLogEntry, Id } from '@auto-crm/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { filterAuditLog } from './audit-filter'
import { actionLabel, changeRows } from './audit.labels'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import AppSelect from '@/shared/components/AppSelect.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { formatDateTime } from '@/shared/format'
import { serviceErrorMessage } from '@/shared/labels'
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

const action = ref<AuditLogEntry['action'] | null>(null)
const search = ref('')
const productId = computed<Id | null>(() => (typeof route.query.product === 'string' ? route.query.product : null))
const limit = ref(PAGE_SIZE)

const categoryPaths = computed(() => new Map(
  [...(categories.data.value ?? []), ...(deletedCategories.data.value ?? [])]
    .map((category) => [category.id, category.path.join(' / ')]),
))
const categoryLabel = (id: Id): string => categoryPaths.value.get(id) ?? t('audit.values.deletedCategory')

const filtered = computed(() => filterAuditLog(items.data.value ?? [], {
  action: action.value,
  search: search.value,
  productId: productId.value,
}))
const visible = computed(() => filtered.value.slice(0, limit.value).map((item) => ({ item, rows: changeRows(item, categoryLabel) })))

// The product the "history" link chose, by name when the device has it.
const onlyProduct = computed(() => {
  if (productId.value === null) return null
  const name = (items.data.value ?? []).find((item) => item.productId === productId.value)?.productName
  return name ? t('audit.onlyProduct', { name }) : t('audit.onlySelectedProduct')
})

watch([action, search, productId], () => {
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
          v-model="search"
          type="search"
          :placeholder="t('audit.search')"
          class="w-full"
        />
      </label>
      <label class="max-w-full min-w-0">
        <span class="sr-only">{{ t('audit.action') }}</span>
        <AppSelect v-model="action">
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

    <ErrorAlert v-if="items.error.value">
      {{ serviceErrorMessage(items.error.value) }}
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
      {{ items.data.value.length === 0 ? t('audit.empty') : t('audit.noMatches') }}
    </p>

    <template v-else>
      <ul class="space-y-2">
        <li
          v-for="{ item, rows } in visible"
          :key="item.entry.id"
          class="rounded-xl bg-white p-4 ring-1 ring-gray-200"
        >
          <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span class="font-medium">{{ actionLabel(item.entry.action) }}</span>
            <RouterLink
              v-if="item.productName !== null"
              :to="{ name: 'product', params: { id: item.productId } }"
              class="
                min-w-0 wrap-anywhere text-blue-700
                hover:underline
              "
            >
              {{ item.productName }}
            </RouterLink>
            <span
              v-else
              class="text-gray-500"
            >{{ t('audit.unknownProduct') }}</span>
            <time
              :datetime="item.entry.at"
              class="ml-auto text-sm whitespace-nowrap text-gray-500"
            >{{ formatDateTime(item.entry.at) }}</time>
          </div>
          <p class="text-sm wrap-anywhere text-gray-600">
            {{ item.entry.actorName ?? t('audit.unknownActor') }}
          </p>
          <dl
            v-if="rows.length > 0"
            class="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm"
          >
            <template
              v-for="row in rows"
              :key="row.label"
            >
              <dt class="wrap-anywhere text-gray-600">
                {{ row.label }}
              </dt>
              <dd class="min-w-0 wrap-anywhere whitespace-pre-line">
                <template v-if="row.before !== null">
                  <span class="sr-only">{{ t('audit.was') }}</span>
                  {{ row.before }}
                  <span aria-hidden="true">{{ t('audit.arrow') }}</span>
                  <span class="sr-only">{{ t('audit.became') }}</span>
                </template>
                {{ row.after }}
              </dd>
            </template>
          </dl>
        </li>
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
