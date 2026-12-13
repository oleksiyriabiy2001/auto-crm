import type { AuditLogEntry } from '@auto-crm/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuditLogService } from './audit-log.service'
import type { TestShop } from './test-shop'
import { createTestShop, serverProduct, serverReceipt, serverRegister, serverShift, TEST_TENANT, TEST_USER, testId } from './test-shop'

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

  it('names a corrected shift and receipt by their register and when they were', async () => {
    const register = testId(20)
    const receipt = testId(30)
    const shift = serverShift(register)
    await shop.seed({
      registers: [serverRegister(register)],
      shifts: [shift],
      receipts: [serverReceipt(receipt, register)],
      auditLog: [
        entry(5, '2026-11-23T10:00:00.000000Z', { entity: 'shift', entityId: shift.id, action: 'correct', changes: { openingCashMinor: { old: 50_000, new: 40_000 } } }),
        entry(6, '2026-11-23T11:00:00.000000Z', { entity: 'receipt', entityId: receipt, action: 'cancel', changes: {} }),
      ],
    })
    const [cancelled, corrected] = await new AuditLogService(shop.access).list()
    expect(cancelled).toMatchObject({ productId: null, shift: null, receipt: { registerName: 'Каса 1', occurredAt: '2026-11-22T09:00:00.000Z' } })
    expect(corrected).toMatchObject({ productId: null, shift: { registerName: 'Каса 1', day: '2026-11-22' }, receipt: null })
  })
})

describe('AuditLogService for staff', () => {
  it('refuses to list the audit log', async () => {
    shop = createTestShop('staff')
    await expect(new AuditLogService(shop.access).list()).rejects.toMatchObject({ code: 'forbidden' })
  })
})
