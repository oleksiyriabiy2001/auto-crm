<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { computed, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'

import { importExportService } from '../import-export.service'
import type { ColumnMapping, ImportCatalog, ImportPlan } from '../import-plan'
import { guessMapping, planImport, readRows } from '../import-plan'
import { CsvError, decodeCsv, MAX_BYTES, MAX_ROWS, parseCsv } from '../csv-text'
import ImportMapping from './ImportMapping.vue'
import ImportPreview from './ImportPreview.vue'
import AppButton from '@/shared/components/AppButton.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { serviceErrorMessage } from '@/shared/utils/labels'

// INV-7: choose a file, map its columns, see what will happen, then import,
// with progress. Nothing is written before the last step.
type Step = 'file' | 'map' | 'preview' | 'writing' | 'done'

const { t } = useI18n()

const step = ref<Step>('file')
const error = ref<string | null>(null)
const fileName = ref('')
const encoding = ref<'utf-8' | 'windows-1251'>('utf-8')
const headers = shallowRef<string[]>([])
const rows = shallowRef<string[][]>([])
const mapping = shallowRef<ColumnMapping | null>(null)
const catalog = shallowRef<ImportCatalog | null>(null)
const plan = shallowRef<ImportPlan | null>(null)
const written = ref(0)
const result = shallowRef<{ done: number, error: string | null } | null>(null)

const names = computed(() => new Map<Id, string>((catalog.value?.products ?? []).map((product) => [product.id, product.name])))
const toWrite = computed(() => plan.value?.rows.filter((row) => row.kind === 'create' || row.kind === 'update').length ?? 0)
const mappingSummary = computed(() => t('importExport.mapping.summary', {
  file: fileName.value,
  rows: rows.value.length,
  encoding: encoding.value === 'utf-8' ? 'UTF-8' : 'Windows-1251',
}))
const progress = computed(() => t('importExport.import.writing', { done: written.value, total: toWrite.value }))
const canPreview = computed(() => mapping.value !== null && [mapping.value.name, mapping.value.sku, mapping.value.barcodes].some((column) => column !== null))

const csvMessage = (e: unknown): string => {
  if (!(e instanceof CsvError)) return t('importExport.file.unreadable')
  switch (e.code) {
    case 'empty':
      return t('importExport.file.empty')
    case 'tooManyRows':
      return t('importExport.file.tooManyRows', { max: MAX_ROWS })
    case 'tooBig':
      return t('importExport.file.tooBig', { max: MAX_BYTES / 1024 / 1024 })
  }
}

const chooseFile = async (event: Event) => {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  error.value = null
  try {
    if (file.size > MAX_BYTES) throw new CsvError('tooBig')
    const decoded = decodeCsv(await file.arrayBuffer())
    const parsed = parseCsv(decoded.text)
    fileName.value = file.name
    encoding.value = decoded.encoding
    headers.value = parsed.headers
    rows.value = parsed.rows
    mapping.value = guessMapping(parsed.headers)
    step.value = 'map'
  } catch (e) {
    error.value = csvMessage(e)
  }
}

const preview = async () => {
  if (!mapping.value) return
  error.value = null
  try {
    catalog.value = await importExportService.catalog()
    plan.value = planImport(readRows(rows.value, mapping.value), catalog.value)
    step.value = 'preview'
  } catch (e) {
    error.value = serviceErrorMessage(e)
  }
}

const write = async () => {
  if (!plan.value) return
  step.value = 'writing'
  written.value = 0
  const outcome = await importExportService.apply(plan.value, (done) => {
    written.value = done
  })
  result.value = { done: outcome.done, error: outcome.error === null ? null : serviceErrorMessage(outcome.error) }
  step.value = 'done'
}

const restart = () => {
  step.value = 'file'
  error.value = null
  plan.value = null
  result.value = null
}
</script>

<template>
  <section class="space-y-4 rounded-xl bg-white p-4 ring-1 ring-gray-200">
    <h2 class="font-semibold">
      {{ t('importExport.import.title') }}
    </h2>

    <ErrorAlert v-if="error">
      {{ error }}
    </ErrorAlert>

    <template v-if="step === 'file'">
      <p class="text-sm text-gray-600">
        {{ t('importExport.import.hint') }}
      </p>
      <label class="block">
        <span class="mb-1 block text-sm font-medium">{{ t('importExport.file.choose') }}</span>
        <input
          type="file"
          accept=".csv,text/csv"
          class="text-sm"
          @change="chooseFile"
        >
      </label>
    </template>

    <template v-else-if="step === 'map' && mapping">
      <p class="text-sm text-gray-600">
        {{ mappingSummary }}
      </p>
      <ImportMapping
        v-model="mapping"
        :headers="headers"
      />
      <p
        v-if="!canPreview"
        class="text-sm text-red-700"
      >
        {{ t('importExport.mapping.needKey') }}
      </p>
      <div class="flex flex-wrap gap-2">
        <AppButton
          :disabled="!canPreview"
          @click="preview"
        >
          {{ t('importExport.mapping.preview') }}
        </AppButton>
        <AppButton
          variant="secondary"
          @click="restart"
        >
          {{ t('importExport.import.otherFile') }}
        </AppButton>
      </div>
    </template>

    <template v-else-if="step === 'preview' && plan">
      <ImportPreview
        :plan="plan"
        :names="names"
      />
      <div class="flex flex-wrap gap-2">
        <AppButton
          :disabled="toWrite === 0"
          @click="write"
        >
          {{ t('importExport.import.write', { count: toWrite }) }}
        </AppButton>
        <AppButton
          variant="secondary"
          @click="step = 'map'"
        >
          {{ t('importExport.import.back') }}
        </AppButton>
      </div>
    </template>

    <div
      v-else-if="step === 'writing'"
      class="space-y-2"
    >
      <p role="status">
        {{ progress }}
      </p>
      <progress
        class="w-full"
        :aria-label="progress"
        :value="written"
        :max="toWrite"
      />
    </div>

    <template v-else-if="step === 'done' && result">
      <p
        v-if="result.error === null"
        class="text-green-700"
        role="status"
      >
        {{ t('importExport.import.done', { count: result.done }) }}
      </p>
      <ErrorAlert v-else>
        {{ t('importExport.import.stopped', { done: result.done, total: toWrite, reason: result.error }) }}
      </ErrorAlert>
      <AppButton
        variant="secondary"
        @click="restart"
      >
        {{ t('importExport.import.another') }}
      </AppButton>
    </template>
  </section>
</template>
