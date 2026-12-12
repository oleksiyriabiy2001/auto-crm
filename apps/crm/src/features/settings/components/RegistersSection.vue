<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import PendingBadge from '@/shared/components/PendingBadge.vue'
import { useConfirm } from '@/shared/composables/useConfirm'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { serviceErrorMessage } from '@/shared/utils/labels'
import { shiftService } from '@/shared/services/shift.service'

// The shop's cash registers: added, renamed and deleted right away, apart
// from the settings form. A deleted register keeps its shifts and receipts.
const { t } = useI18n()
const confirm = useConfirm()
const registers = useLiveQuery(() => shiftService.registers())

const newName = ref('')
const editingId = ref<Id | null>(null)
const editName = ref('')
const error = ref<string | null>(null)
const busy = ref(false)

const rows = computed(() => registers.data.value ?? [])

const run = async (work: () => Promise<unknown>): Promise<boolean> => {
  error.value = null
  busy.value = true
  try {
    await work()
    return true
  } catch (e) {
    error.value = serviceErrorMessage(e)
    return false
  } finally {
    busy.value = false
  }
}

const add = async () => {
  if (await run(() => shiftService.createRegister(newName.value))) newName.value = ''
}

const startEdit = (id: Id, name: string) => {
  editingId.value = id
  editName.value = name
}

const saveEdit = async (id: Id) => {
  if (await run(() => shiftService.renameRegister(id, editName.value))) editingId.value = null
}

const remove = async (id: Id, name: string) => {
  if (await confirm({ message: t('settings.registers.confirmDelete', { name }), confirmLabel: t('settings.registers.delete'), destructive: true })) {
    await run(() => shiftService.deleteRegister(id))
  }
}
</script>

<template>
  <section class="space-y-3 rounded-xl bg-surface p-4 ring-1 ring-line">
    <h2 class="font-semibold">
      {{ t('settings.registers.title') }}
    </h2>
    <p class="text-sm text-ink-muted">
      {{ t('settings.registers.hint') }}
    </p>

    <ul
      v-if="rows.length > 0"
      class="divide-y divide-line-soft"
    >
      <li
        v-for="row in rows"
        :key="row.id"
        class="flex flex-wrap items-center gap-3 py-2"
      >
        <form
          v-if="editingId === row.id"
          class="flex flex-1 flex-wrap gap-2"
          @submit.prevent="saveEdit(row.id)"
        >
          <AppInput
            v-model="editName"
            class="min-w-0 flex-1"
            :aria-label="t('settings.registers.name')"
          />
          <AppButton
            type="submit"
            :disabled="busy"
          >
            {{ t('settings.registers.save') }}
          </AppButton>
          <AppButton
            variant="secondary"
            @click="editingId = null"
          >
            {{ t('settings.registers.cancel') }}
          </AppButton>
        </form>
        <template v-else>
          <span class="min-w-0 flex-1 font-medium wrap-anywhere">{{ row.name }}</span>
          <PendingBadge v-if="row.pending" />
          <AppButton
            variant="link"
            class="text-sm"
            @click="startEdit(row.id, row.name)"
          >
            {{ t('settings.registers.rename') }}
          </AppButton>
          <AppButton
            variant="dangerLink"
            class="text-sm"
            @click="remove(row.id, row.name)"
          >
            {{ t('settings.registers.delete') }}
          </AppButton>
        </template>
      </li>
    </ul>

    <form
      class="flex flex-wrap gap-2"
      @submit.prevent="add"
    >
      <AppInput
        v-model="newName"
        class="min-w-0 flex-1"
        :aria-label="t('settings.registers.newName')"
        :placeholder="t('settings.registers.newName')"
      />
      <AppButton
        type="submit"
        variant="secondary"
        :disabled="busy"
      >
        {{ t('settings.registers.add') }}
      </AppButton>
    </form>
    <ErrorAlert v-if="error">
      {{ error }}
    </ErrorAlert>
  </section>
</template>
