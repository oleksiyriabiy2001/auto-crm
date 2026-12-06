import { BarcodeTextSchema } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import { useNotice } from '@/shared/composables/useNotice'
import { useScanHandler } from '@/shared/composables/useScanner'
import { serviceErrorMessage } from '@/shared/utils/labels'
import { productService } from '@/shared/services/product.service'

// SCN-1: the app-wide answer to a scan. A known code opens its product; an
// unknown one is kept for the caller to offer what to do with it (SCN-4).
// Screens that scan for themselves register their own handler and take over
// while open.
export const useScanLookup = () => {
  const { t } = useI18n()
  const router = useRouter()
  const notice = useNotice()
  const unknownCode = ref<string | null>(null)

  useScanHandler(async (scanned) => {
    const code = BarcodeTextSchema.safeParse(scanned)
    if (!code.success) return
    try {
      const product = await productService.findByBarcode(code.data)
      if (product) {
        unknownCode.value = null
        notice.notify('success', t('scan.found', { name: product.name }), { sound: true })
        await router.push({ name: 'product', params: { id: product.id } })
      } else {
        unknownCode.value = code.data
        notice.notify('warning', t('scan.unknown', { code: code.data }), { sound: true })
      }
    } catch (error) {
      notice.notify('error', serviceErrorMessage(error), { sound: true })
    }
  })

  return {
    unknownCode: readonly(unknownCode),
    dismiss: () => {
      unknownCode.value = null
    },
  }
}
