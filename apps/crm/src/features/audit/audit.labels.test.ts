import { describe, expect, it } from 'vitest'

import { changeRows, fieldLabel } from './audit.labels'
import type { AuditLogItem } from '@/shared/services/audit-log.service'

const PRODUCT = '0190a5d0-0000-7000-8000-0000000000f1'
const CATEGORY = '0190a5d0-0000-7000-8000-0000000000c1'

const item = (fields: Partial<AuditLogItem['entry']>): AuditLogItem => ({
  entry: {
    id: '0190a5d0-0000-7000-8000-000000000101',
    tenantId: '0190a5d0-0000-7000-8000-00000000000a',
    actorId: '0190a5d0-0000-7000-8000-0000000000a1',
    actorName: 'Олена',
    entity: 'product',
    entityId: PRODUCT,
    action: 'update',
    changes: {},
    at: '2026-11-28T10:00:00.000000Z',
    ...fields,
  } as AuditLogItem['entry'],
  productId: PRODUCT,
  productName: 'Олива 5W-30',
  unit: 'l',
  currency: 'UAH',
  shift: null,
  receipt: null,
})

const categoryLabel = (id: string) => (id === CATEGORY ? 'Оливи / Моторні' : 'Видалена категорія')
// Intl puts no-break spaces in numbers; compare with plain ones.
const plain = (rows: ReturnType<typeof changeRows>) =>
  rows.map((row) => ({ ...row, before: row.before?.replace(/\s/g, ' ') ?? null, after: row.after.replace(/\s/g, ' ') }))

describe('changeRows', () => {
  it('shows each changed field with its old and new value, formatted', () => {
    const rows = changeRows(item({
      changes: {
        salePriceMinor: { old: 25_000, new: 26_050 },
        minStock: { old: null, new: 1.5 },
        unit: { old: 'pcs', new: 'l' },
        categoryId: { old: null, new: CATEGORY },
        isActive: { old: true, new: false },
      },
    }), categoryLabel)
    expect(plain(rows)).toStrictEqual([
      { label: 'Ціна продажу', before: '250,00 ₴', after: '260,50 ₴' },
      { label: 'Мінімальний залишок', before: '—', after: '1,5 л' },
      { label: 'Одиниця', before: 'шт', after: 'л' },
      { label: 'Категорія', before: '—', after: 'Оливи / Моторні' },
      { label: 'Активний', before: 'Так', after: 'Ні' },
    ])
  })

  it('leaves out deletedAt: the action already says deleted or restored', () => {
    expect(changeRows(item({ action: 'delete', changes: { deletedAt: { old: null, new: '2026-11-28T10:00:00+00:00' } } }), categoryLabel))
      .toStrictEqual([])
  })

  it('shows an adjustment as its quantity with the unit, and its note', () => {
    const rows = changeRows(item({
      entity: 'stock_movement',
      action: 'adjustment',
      changes: { productId: PRODUCT, quantityDelta: -2, note: 'Перерахунок' },
    }), categoryLabel)
    expect(plain(rows)).toStrictEqual([
      { label: 'Кількість', before: null, after: '-2 л' },
      { label: 'Примітка', before: null, after: 'Перерахунок' },
    ])
  })

  it('shows a shift correction\'s cash before and after', () => {
    const rows = changeRows(item({ entity: 'shift', action: 'correct', changes: { closingCashMinor: { old: 79_000, new: 80_000 } } }), categoryLabel)
    expect(plain(rows)).toStrictEqual([{ label: 'Перераховано', before: '790,00 ₴', after: '800,00 ₴' }])
  })

  it('shows a receipt\'s payments before and after, and nothing more for a cancel', () => {
    const rows = changeRows(item({
      entity: 'receipt',
      action: 'correctPayments',
      changes: { payments: { old: { cashMinor: 29_000, cardMinor: 0, transferMinor: 0 }, new: { cashMinor: 9_000, cardMinor: 20_000, transferMinor: 0 } } },
    }), categoryLabel)
    expect(plain(rows)).toStrictEqual([{ label: 'Оплата', before: 'Готівка 290,00 ₴', after: 'Готівка 90,00 ₴, Картка 200,00 ₴' }])
    expect(changeRows(item({ entity: 'receipt', action: 'cancel', changes: {} }), categoryLabel)).toStrictEqual([])
  })

  it('names the cash registers and shifts setting, on or off', () => {
    const rows = changeRows(item({ entity: 'shop_settings', changes: { shiftsEnabled: { old: false, new: true } } }), categoryLabel)
    expect(rows).toStrictEqual([{ label: 'Каси та зміни', before: 'Ні', after: 'Так' }])
  })

  it('shows a field it does not know by its own name and value', () => {
    expect(changeRows(item({ changes: { weightGrams: { old: 5, new: 6 } } }), categoryLabel))
      .toStrictEqual([{ label: 'weightGrams', before: '5', after: '6' }])
  })
})

describe('fieldLabel', () => {
  it('names known product fields in Ukrainian', () => {
    expect(fieldLabel('costPriceMinor')).toBe('Собівартість')
    expect(fieldLabel('locationNote')).toBe('Де лежить')
  })
})
