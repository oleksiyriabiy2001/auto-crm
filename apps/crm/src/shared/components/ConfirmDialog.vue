<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import { useConfirmRequest } from '@/shared/composables/useConfirm'

// The app's confirm dialog, for useConfirm(). A native modal <dialog> traps
// keyboard focus, closes on Esc and gives focus back to what opened it. Its
// buttons submit a method="dialog" form, so the dialog's returnValue says
// which one was pressed; Esc leaves it empty, which counts as cancel. Cancel
// has focus first, so Enter never deletes by accident.
const { t } = useI18n()
const { request, answer } = useConfirmRequest()
const dialogEl = useTemplateRef<HTMLDialogElement>('dialog-element')
const messageId = useId()

watch(request, async (next) => {
  if (!next) return
  await nextTick()
  const dialog = dialogEl.value
  if (!dialog || dialog.open) return
  dialog.returnValue = ''
  dialog.showModal()
})

const onClose = () => {
  answer(dialogEl.value?.returnValue === 'confirm')
}
</script>

<template>
  <dialog
    ref="dialog-element"
    :aria-labelledby="messageId"
    class="
      m-auto w-[calc(100%-2rem)] max-w-md rounded-xl bg-surface p-6 text-ink shadow-lg
      backdrop:bg-backdrop
    "
    @close="onClose"
  >
    <form
      v-if="request"
      method="dialog"
      class="space-y-6"
    >
      <p
        :id="messageId"
        class="wrap-anywhere"
      >
        {{ request.message }}
      </p>
      <div class="flex flex-wrap justify-end gap-2">
        <AppButton
          type="submit"
          variant="secondary"
          value="cancel"
          autofocus
        >
          {{ request.cancelLabel ?? t('confirm.cancel') }}
        </AppButton>
        <AppButton
          type="submit"
          :variant="request.destructive ? 'danger' : 'primary'"
          value="confirm"
        >
          {{ request.confirmLabel }}
        </AppButton>
      </div>
    </form>
  </dialog>
</template>
