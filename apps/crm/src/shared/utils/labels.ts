import type { MovementType, PaymentMethod, ProductUnit } from '@auto-crm/core'

import { i18n } from '@/i18n'
import { ServiceError } from '@/shared/services/service-error'
import type { SyncPhase } from '@/sync/sync-engine'

// Display text used by several features. Each value has its own case, so
// ESLint can check every message key exists and is used.
const { t } = i18n.global

// The short label for a product's unit, e.g. "шт".
export const unitLabel = (unit: ProductUnit): string => {
  switch (unit) {
    case 'pcs':
      return t('products.units.pcs')
    case 'l':
      return t('products.units.l')
    case 'kg':
      return t('products.units.kg')
    case 'set':
      return t('products.units.set')
    case 'm':
      return t('products.units.m')
  }
}

// How a customer paid, e.g. "Картка".
export const paymentMethodLabel = (method: PaymentMethod): string => {
  switch (method) {
    case 'cash':
      return t('paymentMethods.cash')
    case 'card':
      return t('paymentMethods.card')
    case 'transfer':
      return t('paymentMethods.transfer')
  }
}

// What a stock movement was, e.g. "Продаж".
export const movementTypeLabel = (type: MovementType): string => {
  switch (type) {
    case 'initial':
      return t('products.movementTypes.initial')
    case 'receive':
      return t('products.movementTypes.receive')
    case 'sale':
      return t('products.movementTypes.sale')
    case 'consume':
      return t('products.movementTypes.consume')
    case 'adjustment':
      return t('products.movementTypes.adjustment')
    case 'write_off':
      return t('products.movementTypes.writeOff')
    case 'return':
      return t('products.movementTypes.return')
    case 'cancel':
      return t('products.movementTypes.cancel')
  }
}

// Turns a refused service call into a message for the user.
export const serviceErrorMessage = (error: unknown): string => {
  if (!(error instanceof ServiceError)) return t('errors.service.unknown')
  switch (error.code) {
    case 'notSignedIn':
      return t('errors.service.notSignedIn')
    case 'forbidden':
      return t('errors.service.forbidden')
    case 'notFound':
      return t('errors.service.notFound')
    case 'invalid':
      return t('errors.service.invalid')
    case 'barcodeInUse':
      return t('errors.service.barcodeInUse')
    case 'skuInUse':
      return t('errors.service.skuInUse')
    case 'categoryCycle':
      return t('errors.service.categoryCycle')
    case 'shiftNotOpen':
      return t('errors.service.shiftNotOpen')
    case 'discountTooLarge':
      return t('errors.service.discountTooLarge')
    case 'cardTooLarge':
      return t('errors.service.cardTooLarge')
  }
}

// The sync state in words (SYN-1), for the indicator and what screen readers hear.
export const syncPhaseLabel = (phase: SyncPhase): string => {
  switch (phase) {
    case 'syncing':
      return t('sync.status.syncing')
    case 'offline':
      return t('sync.status.offline')
    case 'error':
      return t('sync.status.error')
    case 'signInRequired':
    case 'accessDenied':
      return t('sync.status.stopped')
    case 'idle':
      return t('sync.status.idle')
  }
}
