<script setup lang="ts">
import { shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'

import ImportWizard from './components/ImportWizard.vue'
import { toCsv } from './csv-export'
import { EXPORT_TEXT_COLUMNS, importExportService } from './import-export.service'
import AppButton from '@/shared/components/AppButton.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { serviceErrorMessage } from '@/shared/labels'

// INV-7 and INV-8 (admins; the route checks the role). Both work offline: the
// export is built from the local data, and an import is saved on the device
// and synced like any other change.
const { t } = useI18n()
const exportError = shallowRef<string | null>(null)

const download = async () => {
  exportError.value = null
  try {
    const csv = toCsv(await importExportService.exportRows(), EXPORT_TEXT_COLUMNS)
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `auto-crm-products-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  } catch (e) {
    exportError.value = serviceErrorMessage(e)
  }
}
</script>

<template>
  <section class="max-w-4xl space-y-4">
    <h1 class="text-2xl font-semibold">
      {{ t('importExport.title') }}
    </h1>

    <section class="space-y-3 rounded-xl bg-white p-4 ring-1 ring-gray-200">
      <h2 class="font-semibold">
        {{ t('importExport.export.title') }}
      </h2>
      <p class="text-sm text-gray-600">
        {{ t('importExport.export.hint') }}
      </p>
      <ErrorAlert v-if="exportError">
        {{ exportError }}
      </ErrorAlert>
      <AppButton @click="download">
        {{ t('importExport.export.download') }}
      </AppButton>
    </section>

    <ImportWizard />
  </section>
</template>
