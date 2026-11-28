import type { Operation } from '@auto-crm/core'
import { describe, expect, it } from 'vitest'

import { FAKE_USER, FakeGateway } from './fake-gateway'

// FakeGateway stands in for the server in sync tests, so its audit log must
// follow the server's rules (supabase/tests/database/audit_log_stream.test.sql).
const PRODUCT = '0190a5d0-0000-7000-8000-0000000000f1'
let counter = 0
const envelope = () => ({
  id: `0190a5d0-0000-7000-8000-${String(++counter).padStart(12, '0')}`,
  clientTimestamp: '2026-11-28T10:00:00Z',
  deviceId: '0190a5d0-0000-7000-8000-0000000000d1',
})

const operations: Operation[] = [
  {
    ...envelope(),
    type: 'product.create',
    payload: {
      id: PRODUCT, sku: null, name: 'Олива', description: null, categoryId: null, unit: 'l', costPriceMinor: 32_000,
      salePriceMinor: 41_500, currency: 'UAH', minStock: null, locationNote: null, isActive: true, barcodes: [],
    },
  },
  { ...envelope(), type: 'product.update', baseVersion: 1, payload: { id: PRODUCT, changes: { salePriceMinor: 45_000, name: 'Олива' } } },
  {
    ...envelope(),
    type: 'stock.move',
    payload: {
      id: '0190a5d0-0000-7000-8000-0000000000c1', productId: PRODUCT, type: 'adjustment', quantityDelta: -2,
      unitCostMinor: 32_000, unitPriceMinor: 45_000, currency: 'UAH', note: 'Перерахунок', occurredAt: '2026-11-28T10:00:00Z',
    },
  },
]

const pulledAudit = async (role: 'staff' | 'admin') => {
  const gateway = new FakeGateway()
  gateway.bootstrapResponse.membership.role = role
  await gateway.pushOperations({ operations })
  return (await gateway.pullAuditLog({ cursor: null })).entries
}

describe('FakeGateway audit log', () => {
  it('audits the fields an edit really changed, and adjustments, for admins', async () => {
    expect(await pulledAudit('admin')).toMatchObject([
      { entity: 'product', action: 'update', entityId: PRODUCT, actorId: FAKE_USER, actorName: 'Staff', changes: { salePriceMinor: { old: 41_500, new: 45_000 } } },
      { entity: 'stock_movement', action: 'adjustment', changes: { productId: PRODUCT, quantityDelta: -2, note: 'Перерахунок' } },
    ])
    expect((await pulledAudit('admin'))[0]?.changes).not.toHaveProperty('name')
  })

  it('pulls no audit log for staff', async () => {
    expect(await pulledAudit('staff')).toStrictEqual([])
  })

  it('keeps audit entries out of the normal pull', async () => {
    const gateway = new FakeGateway()
    gateway.bootstrapResponse.membership.role = 'admin'
    await gateway.pushOperations({ operations })
    expect((await gateway.pullChanges({ cursor: null })).changes).not.toHaveProperty('auditLog')
  })
})
