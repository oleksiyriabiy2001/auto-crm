import { describe, expect, it } from 'vitest'

import { filterAuditLog } from './audit-filter'
import type { AuditLogItem } from '@/shared/services/audit-log.service'

const OIL = '0190a5d0-0000-7000-8000-0000000000f1'
const FILTER = '0190a5d0-0000-7000-8000-0000000000f2'

const item = (n: number, action: AuditLogItem['entry']['action'], productId: string, productName: string | null): AuditLogItem => ({
  entry: { id: `0190a5d0-0000-7000-8000-00000000010${String(n)}`, action } as AuditLogItem['entry'],
  productId,
  productName,
  unit: null,
  currency: 'UAH',
  shift: null,
  receipt: null,
})

const items = [
  item(1, 'update', OIL, 'Олива 5W-30'),
  item(2, 'adjustment', OIL, 'Олива 5W-30'),
  item(3, 'delete', FILTER, 'Фільтр масляний'),
  item(4, 'update', FILTER, null),
]
const ids = (result: AuditLogItem[]) => result.map((i) => i.entry.id.slice(-1))

describe('filterAuditLog', () => {
  it('keeps everything without filters', () => {
    expect(ids(filterAuditLog(items, { action: null, search: '', productId: null }))).toStrictEqual(['1', '2', '3', '4'])
  })

  it('filters by action', () => {
    expect(ids(filterAuditLog(items, { action: 'update', search: '', productId: null }))).toStrictEqual(['1', '4'])
  })

  it('searches product names, ignoring case and surrounding spaces', () => {
    expect(ids(filterAuditLog(items, { action: null, search: '  олива ', productId: null }))).toStrictEqual(['1', '2'])
  })

  it('shows one product, its adjustments included', () => {
    expect(ids(filterAuditLog(items, { action: null, search: '', productId: OIL }))).toStrictEqual(['1', '2'])
    expect(ids(filterAuditLog(items, { action: null, search: '', productId: FILTER }))).toStrictEqual(['3', '4'])
  })
})
