import type { AuditLogEntry, Id, Payments } from '@auto-crm/core'
import { paymentMethodsUsed, ProductUnitSchema } from '@auto-crm/core'

import { i18n } from '@/i18n'
import { formatMoney, formatQuantity } from '@/shared/utils/format'
import { paymentMethodLabel, unitLabel } from '@/shared/utils/labels'
import type { AuditLogItem } from '@/shared/services/audit-log.service'

const { t } = i18n.global

// What happened, e.g. "Зміна товару".
export const actionLabel = (action: AuditLogEntry['action']): string => {
  switch (action) {
    case 'update':
      return t('audit.actions.update')
    case 'delete':
      return t('audit.actions.delete')
    case 'restore':
      return t('audit.actions.restore')
    case 'adjustment':
      return t('audit.actions.adjustment')
    case 'correct':
      return t('audit.actions.correct')
    case 'correctPayments':
      return t('audit.actions.correctPayments')
    case 'cancel':
      return t('audit.actions.cancel')
  }
}

// A product or settings field's name. A field this version does not know
// (added on the server later) shows as the server named it.
export const fieldLabel = (field: string): string => {
  switch (field) {
    case 'name':
      return t('audit.fields.name')
    case 'sku':
      return t('audit.fields.sku')
    case 'description':
      return t('audit.fields.description')
    case 'categoryId':
      return t('audit.fields.categoryId')
    case 'unit':
      return t('audit.fields.unit')
    case 'costPriceMinor':
      return t('audit.fields.costPriceMinor')
    case 'salePriceMinor':
      return t('audit.fields.salePriceMinor')
    case 'minStock':
      return t('audit.fields.minStock')
    case 'locationNote':
      return t('audit.fields.locationNote')
    case 'isActive':
      return t('audit.fields.isActive')
    case 'displayName':
      return t('audit.fields.displayName')
    case 'legalName':
      return t('audit.fields.legalName')
    case 'address':
      return t('audit.fields.address')
    case 'phone':
      return t('audit.fields.phone')
    case 'email':
      return t('audit.fields.email')
    case 'taxId':
      return t('audit.fields.taxId')
    case 'iban':
      return t('audit.fields.iban')
    case 'defaultMinStock':
      return t('audit.fields.defaultMinStock')
    case 'shiftsEnabled':
      return t('audit.fields.shiftsEnabled')
    default:
      return field
  }
}

// One line of an entry: a field before and after, or (for an adjustment) a
// value with no "before".
export interface ChangeRow {
  label: string
  before: string | null
  after: string
}

const plainText = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value))

const withUnit = (quantity: number, item: AuditLogItem): string =>
  item.unit === null ? formatQuantity(quantity) : `${formatQuantity(quantity)} ${unitLabel(item.unit)}`

// A stored field value for reading: money, quantities, units, categories and
// yes/no in Ukrainian; a blank value as a dash.
const formatValue = (field: string, value: unknown, item: AuditLogItem, categoryLabel: (id: Id) => string): string => {
  if (value === null || value === undefined || value === '') return t('audit.values.empty')
  switch (field) {
    case 'costPriceMinor':
    case 'salePriceMinor':
      return typeof value === 'number' ? formatMoney(value, item.currency) : plainText(value)
    case 'minStock':
      return typeof value === 'number' ? withUnit(value, item) : plainText(value)
    case 'defaultMinStock':
      return typeof value === 'number' ? formatQuantity(value) : plainText(value)
    case 'unit': {
      const unit = ProductUnitSchema.safeParse(value)
      return unit.success ? unitLabel(unit.data) : plainText(value)
    }
    case 'categoryId':
      return typeof value === 'string' ? categoryLabel(value) : plainText(value)
    case 'isActive':
    case 'shiftsEnabled':
      if (typeof value !== 'boolean') return plainText(value)
      return value ? t('audit.values.yes') : t('audit.values.no')
    default:
      return plainText(value)
  }
}

// How a receipt was paid, e.g. "Готівка 100,00 грн, Картка 190,00 грн".
const paymentsText = (payments: Payments): string => {
  const amounts = { cash: payments.cashMinor, card: payments.cardMinor, transfer: payments.transferMinor }
  const used = paymentMethodsUsed(payments)
  if (used.length === 0) return t('audit.values.empty')
  return used.map((method) => `${paymentMethodLabel(method)} ${formatMoney(amounts[method], 'UAH')}`).join(', ')
}

// What an entry changed, line by line. A delete or restore changes only
// deletedAt, and a cancelled receipt nothing else, which their action already
// says, so they have no lines.
export const changeRows = (item: AuditLogItem, categoryLabel: (id: Id) => string): ChangeRow[] => {
  const { entry } = item
  if (entry.entity === 'shift') {
    const { openingCashMinor, closingCashMinor } = entry.changes
    return [
      ...(openingCashMinor
        ? [{ label: t('audit.shift.openingCashMinor'), before: formatMoney(openingCashMinor.old, 'UAH'), after: formatMoney(openingCashMinor.new, 'UAH') }]
        : []),
      ...(closingCashMinor
        ? [{ label: t('audit.shift.closingCashMinor'), before: formatMoney(closingCashMinor.old, 'UAH'), after: formatMoney(closingCashMinor.new, 'UAH') }]
        : []),
    ]
  }
  if (entry.entity === 'receipt') {
    if (entry.action === 'cancel') return []
    const { payments } = entry.changes
    return [{ label: t('audit.receipt.payments'), before: paymentsText(payments.old), after: paymentsText(payments.new) }]
  }
  if (entry.action === 'adjustment') {
    const { quantityDelta, note } = entry.changes
    return [
      { label: t('audit.adjustment.quantity'), before: null, after: `${quantityDelta > 0 ? '+' : ''}${withUnit(quantityDelta, item)}` },
      { label: t('audit.adjustment.note'), before: null, after: note },
    ]
  }
  return Object.entries(entry.changes)
    .filter(([field]) => field !== 'deletedAt')
    .map(([field, change]) => ({
      label: fieldLabel(field),
      before: formatValue(field, change.old, item, categoryLabel),
      after: formatValue(field, change.new, item, categoryLabel),
    }))
}
