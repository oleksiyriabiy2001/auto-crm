import { shiftId } from '@auto-crm/core'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ProductService } from './product.service'
import { RefundService } from './refund.service'
import { ShiftService } from './shift.service'
import type { TestShop } from './test-shop'
import { createTestShop, serverProduct, serverRegister, serverSettings, serverShift, TEST_NOW, testId } from './test-shop'

// The real gateway reads Vite env vars and `window`, which tests don't have.
vi.mock('@/gateway', () => ({ gateway: {} }))

const REGISTER = testId(1)
const SHIFT = shiftId(REGISTER, '2026-11-22')
const FILTER = testId(10)
const OIL = testId(11)

let shop: TestShop

afterEach(() => {
  shop.db.close()
})

const open = async (shiftFields: Parameters<typeof serverShift>[1] = {}) => {
  shop = createTestShop('staff')
  await shop.seed({
    settings: serverSettings({ shiftsEnabled: true }),
    registers: [serverRegister(REGISTER)],
    shifts: [serverShift(REGISTER, shiftFields)],
    products: [
      serverProduct(FILTER, { salePriceMinor: 29_000, costPriceMinor: 18_000 }),
      serverProduct(OIL, { name: 'Олива', unit: 'l', salePriceMinor: 36_000, deletedAt: TEST_NOW }),
    ],
  })
  return new RefundService(shop.access, new ShiftService(shop.access))
}

describe('RefundService.create', () => {
  it('brings the goods back at their current prices and gives that back, the one way chosen', async () => {
    const service = await open()
    await service.create({ shiftId: SHIFT, method: 'cash', lines: [{ productId: FILTER, quantity: 2 }, { productId: OIL, quantity: 0.5 }] })

    expect(await shop.outbox()).toMatchObject([{
      type: 'refund.create',
      payload: {
        shiftId: SHIFT,
        // 2 × 290,00 + 0,5 × 360,00, a deleted product included.
        payments: { cashMinor: 76_000, cardMinor: 0, transferMinor: 0 },
        occurredAt: TEST_NOW,
        lines: [
          { productId: FILTER, quantityDelta: 2, unitPriceMinor: 29_000, unitCostMinor: 18_000 },
          { productId: OIL, quantityDelta: 0.5, unitPriceMinor: 36_000 },
        ],
      },
    }])
    expect(shop.syncRequests()).toBe(1)
    const products = await new ProductService(shop.access).list()
    expect(products.find((row) => row.id === FILTER)?.quantity).toBe(2)
  })

  it('gives back the amount the seller agreed, by card or transfer too', async () => {
    const service = await open()
    await service.create({ shiftId: SHIFT, method: 'card', amountMinor: 25_000, lines: [{ productId: FILTER, quantity: 1 }] })
    await service.create({ shiftId: SHIFT, method: 'transfer', amountMinor: 0, lines: [{ productId: FILTER, quantity: 1 }] })
    expect((await shop.outbox()).map((operation) => operation.type === 'refund.create' ? operation.payload.payments : null)).toStrictEqual([
      { cashMinor: 0, cardMinor: 25_000, transferMinor: 0 },
      { cashMinor: 0, cardMinor: 0, transferMinor: 0 },
    ])
  })

  it('needs the shift open, and refuses bad input', async () => {
    const closed = await open({ closedAt: TEST_NOW, closedBy: testId(5), closingCashMinor: 0 })
    await expect(closed.create({ shiftId: SHIFT, method: 'cash', lines: [{ productId: FILTER, quantity: 1 }] }))
      .rejects.toMatchObject({ code: 'shiftNotOpen' })
    shop.db.close()

    const service = await open()
    await expect(service.create({ shiftId: SHIFT, method: 'cash', lines: [] })).rejects.toMatchObject({ code: 'invalid' })
    await expect(service.create({ shiftId: SHIFT, method: 'cash', lines: [{ productId: FILTER, quantity: 0 }] })).rejects.toMatchObject({ code: 'invalid' })
    await expect(service.create({ shiftId: SHIFT, method: 'cash', amountMinor: -1, lines: [{ productId: FILTER, quantity: 1 }] }))
      .rejects.toMatchObject({ code: 'invalid' })
    await expect(service.create({ shiftId: SHIFT, method: 'cash', lines: [{ productId: testId(99), quantity: 1 }] }))
      .rejects.toMatchObject({ code: 'notFound' })
    expect(await shop.outbox()).toStrictEqual([])
  })
})
