<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { importFieldLabel } from '../import-export.labels'
import type { ColumnMapping } from '../import-plan'
import { IMPORT_FIELDS } from '../import-plan'
import AppSelect from '@/shared/components/AppSelect.vue'

// Which spreadsheet column goes into which product field. The guesses come
// preselected; any field can be left out.
const { headers } = defineProps<{ headers: readonly string[] }>()
const mapping = defineModel<ColumnMapping>({ required: true })

const { t } = useI18n()

const setColumn = (field: keyof ColumnMapping, column: number | null) => {
  mapping.value = { ...mapping.value, [field]: column }
}
</script>

<template>
  <div
    class="
      grid gap-3
      sm:grid-cols-2
    "
  >
    <label
      v-for="field in IMPORT_FIELDS"
      :key="field"
      class="block"
    >
      <span class="mb-1 block text-sm font-medium">{{ importFieldLabel(field) }}</span>
      <AppSelect
        :model-value="mapping[field]"
        class="w-full"
        @update:model-value="setColumn(field, $event)"
      >
        <option :value="null">
          {{ t('importExport.mapping.skip') }}
        </option>
        <option
          v-for="(header, index) in headers"
          :key="index"
          :value="index"
        >
          {{ header || t('importExport.mapping.column', { number: index + 1 }) }}
        </option>
      </AppSelect>
    </label>
  </div>
</template>
