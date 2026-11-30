import { BarcodeTextSchema } from '@auto-crm/core'
import { readonly, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import { useScanFeedback } from '@/shared/composables/useScanFeedback'
import { useScanHandler } from '@/shared/composables/useScanner'
import { serviceErrorMessage } from '@/shared/labels'
import { productService } from '@/shared/services/product.service'

// SCN-1: the app-wide answer to a scan. A known code opens its product; an
// unknown one is kept for the caller to offer what to do with it (SCN-4).
// Screens that scan for themselves register their own handler and take over
// while open.
export const useScanLookup = () => {
  const { t } = useI18n()
  const router = useRouter()
  const feedback = useScanFeedback()
  const unknownCode = shallowRef<string | null>(null)

  useScanHandler(async (scanned) => {
    const code = BarcodeTextSchema.safeParse(scanned)
    if (!code.success) return
    try {
      const product = await productService.findByBarcode(code.data)
      if (product) {
        unknownCode.value = null
        feedback.signal('found', t('scan.found', { name: product.name }))
        await router.push({ name: 'product', params: { id: product.id } })
      } else {
        unknownCode.value = code.data
        feedback.signal('unknown', t('scan.unknown', { code: code.data }))
      }
    } catch (error) {
      feedback.signal('error', serviceErrorMessage(error))
    }
  })

  return {
    unknownCode: readonly(unknownCode),
    dismiss: () => {
      unknownCode.value = null
    },
  }
}
