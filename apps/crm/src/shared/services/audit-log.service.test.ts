import type { AuditLogEntry } from '@auto-crm/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuditLogService } from './audit-log.service'
import type { TestShop } from './test-shop'
import { createTestShop, serverProduct, TEST_TENANT, TEST_USER, testId } from './test-shop'

// The real gateway reads Vite env vars and `window`, which tests don't have.
vi.mock('@/gateway', () => ({ gateway: {} }))

const OIL = testId(1)
const DELETED = testId(2)
const MOVEMENT = testId(3)

const entry = (n: number, at: string, fields: Partial<AuditLogEntry> = {}): AuditLogEntry => ({
  id: testId(100 + n),
  tenantId: TEST_TENANT,
  actorId: TEST_USER,
  actorName: 'Олена',
  entity: 'product',
  entityId: OIL,
  action: 'update',
  changes: { salePriceMinor: { old: 25_000, new: 26_000 } },
  at,
  ...fields,
} as AuditLogEntry)

let shop: TestShop

afterEach(() => {
  shop.db.close()
})

describe('AuditLogService', () => {
  beforeEach(async () => {
    shop = createTestShop('admin')
    await shop.seed({
      products: [
        serverProduct(OIL, { name: 'Олива 5W-30', unit: 'l' }),
        serverProduct(DELETED, { name: 'Фільтр', deletedAt: '2026-11-21T09:00:00.000Z' }),
      ],
      auditLog: [
        entry(1, '2026-11-21T10:00:00.000000Z'),
        entry(2, '2026-11-22T10:00:00.000000Z', {
          entity: 'stock_movement',
          entityId: MOVEMENT,
          action: 'adjustment',
          changes: { productId: OIL, quantityDelta: -2, note: 'Перерахунок' },
        }),
        entry(3, '2026-11-20T10:00:00.000000Z', { entityId: DELETED, action: 'delete', changes: { deletedAt: { old: null, new: '2026-11-20T10:00:00+00:00' } } }),
      ],
    })
  })

  it('lists entries newest first with their product, deleted products included', async () => {
    const items = await new AuditLogService(shop.access).list()
    expect(items.map((item) => [item.entry.id, item.productId, item.productName])).toStrictEqual([
      [testId(102), OIL, 'Олива 5W-30'],
      [testId(101), OIL, 'Олива 5W-30'],
      [testId(103), DELETED, 'Фільтр'],
    ])
    expect(items[0]).toMatchObject({ unit: 'l', currency: 'UAH' })
  })

  it('keeps an entry whose product is not on the device', async () => {
    const missing = testId(9)
    await shop.seed({ auditLog: [entry(4, '2026-11-23T10:00:00.000000Z', { entityId: missing })] })
    const [item] = await new AuditLogService(shop.access).list()
    expect(item).toMatchObject({ productId: missing, productName: null, unit: null })
  })
})

describe('AuditLogService for staff', () => {
  it('refuses to list the audit log', async () => {
    shop = createTestShop('staff')
    await expect(new AuditLogService(shop.access).list()).rejects.toMatchObject({ code: 'forbidden' })
  })
})
