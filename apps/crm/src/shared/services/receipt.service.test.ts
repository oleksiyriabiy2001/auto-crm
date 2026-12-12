import { shiftId } from '@auto-crm/core'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ProductService } from './product.service'
import { ReceiptService } from './receipt.service'
import { ShiftService } from './shift.service'
import type { TestShop } from './test-shop'
import { createTestShop, serverMovement, serverProduct, serverRegister, serverSettings, serverShift, TEST_NOW, testId } from './test-shop'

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
    products: [serverProduct(FILTER, { salePriceMinor: 29_000, costPriceMinor: 18_000 }), serverProduct(OIL, { name: 'Олива', unit: 'l', salePriceMinor: 36_000 })],
    movements: [serverMovement(testId(20), FILTER, 5)],
  })
  return new ReceiptService(shop.access, new ShiftService(shop.access))
}

describe('ReceiptService.create', () => {
  it('records the receipt with its lines at the products\' current prices, and takes the stock out', async () => {
    const service = await open()
    await service.create({ shiftId: SHIFT, paymentMethod: 'card', lines: [{ productId: FILTER, quantity: 2 }, { productId: OIL, quantity: 1.5 }] })

    const [operation] = await shop.outbox()
    expect(operation).toMatchObject({
      type: 'receipt.create',
      payload: {
        shiftId: SHIFT,
        paymentMethod: 'card',
        currency: 'UAH',
        occurredAt: TEST_NOW,
        lines: [
          { productId: FILTER, quantityDelta: -2, unitPriceMinor: 29_000, unitCostMinor: 18_000 },
          { productId: OIL, quantityDelta: -1.5, unitPriceMinor: 36_000, unitCostMinor: 15_000 },
        ],
      },
    })
    expect(shop.syncRequests()).toBe(1)
    const products = await new ProductService(shop.access).list()
    expect(products.find((row) => row.id === FILTER)?.quantity).toBe(3)
    expect(products.find((row) => row.id === OIL)?.quantity).toBe(-1.5)
  })

  it('needs the shift open', async () => {
    const closed = await open({ closedAt: TEST_NOW, closedBy: testId(5), closingCashMinor: 0 })
    await expect(closed.create({ shiftId: SHIFT, paymentMethod: 'cash', lines: [{ productId: FILTER, quantity: 1 }] }))
      .rejects.toMatchObject({ code: 'shiftNotOpen' })
    shop.db.close()

    const yesterday = await open({ id: shiftId(REGISTER, '2026-11-21'), day: '2026-11-21' })
    await expect(yesterday.create({ shiftId: shiftId(REGISTER, '2026-11-21'), paymentMethod: 'cash', lines: [{ productId: FILTER, quantity: 1 }] }))
      .rejects.toMatchObject({ code: 'shiftNotOpen' })
    expect(await shop.outbox()).toStrictEqual([])
  })

  it('refuses an empty receipt, a quantity that is not positive, or an unknown product', async () => {
    const service = await open()
    await expect(service.create({ shiftId: SHIFT, paymentMethod: 'cash', lines: [] })).rejects.toMatchObject({ code: 'invalid' })
    await expect(service.create({ shiftId: SHIFT, paymentMethod: 'cash', lines: [{ productId: FILTER, quantity: 0 }] })).rejects.toMatchObject({ code: 'invalid' })
    await expect(service.create({ shiftId: SHIFT, paymentMethod: 'cash', lines: [{ productId: FILTER, quantity: 1 }, { productId: testId(99), quantity: 1 }] }))
      .rejects.toMatchObject({ code: 'notFound' })
    expect(await shop.outbox()).toStrictEqual([])
  })
})
