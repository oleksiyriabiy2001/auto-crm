import type { Id, Slip } from '@auto-crm/core'

import { useNotice } from './useNotice'
import { i18n } from '@/i18n'
import type { SlipView } from '@/shared/services/slip.service'
import { slipService } from '@/shared/services/slip.service'

// Prints a receipt's or refund's slip (SHF-7) on the 80 mm receipt printer,
// through the browser's print dialog (Chrome started with --kiosk-printing
// skips it). ReceiptSlip, mounted once in App.vue, renders the slip; while it
// prints, <html> carries `printing-receipt`, so print CSS (the receipt-print
// variant) shows only the slip, on paper 80 mm wide.
//
//   const printReceipt = useReceiptPrint()
//   void printReceipt('receipt', id)

// The slip being printed, app-wide.
const slip = shallowRef<SlipView | null>(null)
// Undoes the last print's page size and class.
let cleanup: (() => void) | null = null

export const useReceiptSlip = () => readonly(slip)

export const useReceiptPrint = () => {
  const notice = useNotice()
  return async (kind: Slip['kind'], id: Id): Promise<void> => {
    cleanup?.()
    try {
      slip.value = kind === 'receipt' ? await slipService.receipt(id) : await slipService.refund(id)
    } catch {
      notice.notify('error', i18n.global.t('slip.failed'))
      return
    }
    await nextTick()
    const page = document.createElement('style')
    page.textContent = '@page { size: 80mm auto; margin: 0; }'
    document.head.append(page)
    document.documentElement.classList.add('printing-receipt')
    const done = () => {
      page.remove()
      document.documentElement.classList.remove('printing-receipt')
      slip.value = null
      cleanup = null
    }
    cleanup = done
    window.addEventListener('afterprint', done, { once: true })
    window.print()
  }
}
