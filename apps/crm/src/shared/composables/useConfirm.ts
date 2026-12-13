// Asks the user to confirm an action in the app's own dialog (ConfirmDialog,
// mounted once in App.vue), instead of the browser's window.confirm, which
// can't be styled or translated and blocks the page.
//
//   const confirm = useConfirm()
//   if (await confirm({ message: t('…'), confirmLabel: t('…'), destructive: true })) remove()

export interface ConfirmRequest {
  message: string
  confirmLabel: string
  destructive?: boolean // a delete or discard: the confirm button is red
  // The button that keeps things as they are, when "Скасувати" would read
  // like the action itself (cancelling a receipt).
  cancelLabel?: string
}

interface PendingConfirm extends ConfirmRequest {
  resolve: (confirmed: boolean) => void
}

// One question at a time, app-wide. Replaced as a whole; holds a callback.
const pending = shallowRef<PendingConfirm | null>(null)

export const useConfirm = () => (request: ConfirmRequest): Promise<boolean> => new Promise((resolve) => {
  // A new question while one is open counts as "no" to the old one.
  pending.value?.resolve(false)
  pending.value = { ...request, resolve }
})

// For ConfirmDialog: the open question and how to answer it.
export const useConfirmRequest = () => ({
  request: readonly(pending),
  answer: (confirmed: boolean): void => {
    const current = pending.value
    pending.value = null
    current?.resolve(confirmed)
  },
})
