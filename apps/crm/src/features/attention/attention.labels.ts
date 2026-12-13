import type { OperationType, RejectReason } from '@auto-crm/core'

import { i18n } from '@/i18n'

const { t } = i18n.global

// What a refused change was.
export const operationLabel = (type: OperationType): string => {
  switch (type) {
    case 'category.create':
      return t('attention.operations.categoryCreate')
    case 'category.update':
      return t('attention.operations.categoryUpdate')
    case 'category.delete':
      return t('attention.operations.categoryDelete')
    case 'category.restore':
      return t('attention.operations.categoryRestore')
    case 'product.create':
      return t('attention.operations.productCreate')
    case 'product.update':
      return t('attention.operations.productUpdate')
    case 'product.delete':
      return t('attention.operations.productDelete')
    case 'product.restore':
      return t('attention.operations.productRestore')
    case 'barcode.add':
      return t('attention.operations.barcodeAdd')
    case 'barcode.remove':
      return t('attention.operations.barcodeRemove')
    case 'stock.move':
      return t('attention.operations.stockMove')
    case 'settings.update':
      return t('attention.operations.settingsUpdate')
    case 'register.create':
      return t('attention.operations.registerCreate')
    case 'register.update':
      return t('attention.operations.registerUpdate')
    case 'register.delete':
      return t('attention.operations.registerDelete')
    case 'shift.open':
      return t('attention.operations.shiftOpen')
    case 'shift.close':
      return t('attention.operations.shiftClose')
    case 'receipt.create':
      return t('attention.operations.receiptCreate')
    case 'refund.create':
      return t('attention.operations.refundCreate')
    case 'shift.correct':
      return t('attention.operations.shiftCorrect')
    case 'receipt.correctPayments':
      return t('attention.operations.receiptCorrectPayments')
    case 'receipt.cancel':
      return t('attention.operations.receiptCancel')
    case 'cashEntry.create':
      return t('attention.operations.cashEntryCreate')
  }
}

// Why the server refused it.
export const reasonLabel = (reason: RejectReason): string => {
  switch (reason) {
    case 'forbidden':
      return t('attention.reasons.forbidden')
    case 'tenantSuspended':
      return t('attention.reasons.tenantSuspended')
    case 'barcodeConflict':
      return t('attention.reasons.barcodeConflict')
    case 'skuConflict':
      return t('attention.reasons.skuConflict')
    case 'categoryCycle':
      return t('attention.reasons.categoryCycle')
    case 'notFound':
      return t('attention.reasons.notFound')
    case 'invalidPayload':
      return t('attention.reasons.invalidPayload')
  }
}
