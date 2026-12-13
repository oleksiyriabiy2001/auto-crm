import { cancelMovementId, shiftId } from '@auto-crm/core'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ProductService } from './product.service'
import { ReceiptService } from './receipt.service'
import { ShiftService } from './shift.service'
import type { TestShop } from './test-shop'
import { createTestShop, serverMovement, serverProduct, serverReceipt, serverRegister, serverSettings, serverShift, TEST_NOW, testId } from './test-shop'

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
    await service.create({ shiftId: SHIFT, payment: { method: 'card' }, lines: [{ productId: FILTER, quantity: 2 }, { productId: OIL, quantity: 1.5 }] })

    const [operation] = await shop.outbox()
    expect(operation).toMatchObject({
      type: 'receipt.create',
      payload: {
        shiftId: SHIFT,
        payments: { cashMinor: 0, cardMinor: 112_000, transferMinor: 0 },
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

  it('takes a discount off the whole receipt, at most what its priced lines come to', async () => {
    const service = await open()
    await shop.seed({ products: [serverProduct(testId(12), { name: 'Без ціни', salePriceMinor: null })] })
    // 2 × 290,00 + 1,5 × 360,00 = 1 120,00; the unpriced line adds nothing.
    const lines = [{ productId: FILTER, quantity: 2 }, { productId: OIL, quantity: 1.5 }, { productId: testId(12), quantity: 1 }]
    await expect(service.create({ shiftId: SHIFT, payment: { method: 'cash' }, discountMinor: 112_001, lines }))
      .rejects.toMatchObject({ code: 'discountTooLarge' })
    expect(await shop.outbox()).toStrictEqual([])

    await service.create({ shiftId: SHIFT, payment: { method: 'cash' }, discountMinor: 112_000, lines })
    expect(await shop.outbox()).toMatchObject([{ type: 'receipt.create', payload: { discountMinor: 112_000 } }])
  })

  it('records no discount unless one is given, and refuses a negative one', async () => {
    const service = await open()
    await expect(service.create({ shiftId: SHIFT, payment: { method: 'cash' }, discountMinor: -1, lines: [{ productId: FILTER, quantity: 1 }] }))
      .rejects.toMatchObject({ code: 'invalid' })
    await service.create({ shiftId: SHIFT, payment: { method: 'cash' }, lines: [{ productId: FILTER, quantity: 1 }] })
    expect(await shop.outbox()).toMatchObject([{ payload: { discountMinor: 0 } }])
  })

  it('takes part by card and the rest in cash, or all of it one way', async () => {
    const service = await open()
    // 2 × 290,00 + 1,5 × 360,00 = 1 120,00 due.
    const lines = [{ productId: FILTER, quantity: 2 }, { productId: OIL, quantity: 1.5 }]
    await service.create({ shiftId: SHIFT, payment: { method: 'split', cardMinor: 60_000 }, lines })
    await service.create({ shiftId: SHIFT, payment: { method: 'transfer' }, lines })
    // 20,00 off: 1 100,00 due, all of it by card.
    await service.create({ shiftId: SHIFT, payment: { method: 'split', cardMinor: 110_000 }, discountMinor: 2_000, lines })
    expect((await shop.outbox()).map((operation) => operation.type === 'receipt.create' ? operation.payload.payments : null)).toStrictEqual([
      { cashMinor: 52_000, cardMinor: 60_000, transferMinor: 0 },
      { cashMinor: 0, cardMinor: 0, transferMinor: 112_000 },
      { cashMinor: 0, cardMinor: 110_000, transferMinor: 0 },
    ])
  })

  it('refuses a card part above what is due, or a negative one', async () => {
    const service = await open()
    const lines = [{ productId: FILTER, quantity: 1 }]
    await expect(service.create({ shiftId: SHIFT, payment: { method: 'split', cardMinor: 29_001 }, lines }))
      .rejects.toMatchObject({ code: 'cardTooLarge' })
    await expect(service.create({ shiftId: SHIFT, payment: { method: 'split', cardMinor: -1 }, lines }))
      .rejects.toMatchObject({ code: 'invalid' })
    expect(await shop.outbox()).toStrictEqual([])
  })

  it('needs the shift open', async () => {
    const closed = await open({ closedAt: TEST_NOW, closedBy: testId(5), closingCashMinor: 0 })
    await expect(closed.create({ shiftId: SHIFT, payment: { method: 'cash' }, lines: [{ productId: FILTER, quantity: 1 }] }))
      .rejects.toMatchObject({ code: 'shiftNotOpen' })
    shop.db.close()

    const yesterday = await open({ id: shiftId(REGISTER, '2026-11-21'), day: '2026-11-21' })
    await expect(yesterday.create({ shiftId: shiftId(REGISTER, '2026-11-21'), payment: { method: 'cash' }, lines: [{ productId: FILTER, quantity: 1 }] }))
      .rejects.toMatchObject({ code: 'shiftNotOpen' })
    expect(await shop.outbox()).toStrictEqual([])
  })

  it('refuses an empty receipt, a quantity that is not positive, or an unknown product', async () => {
    const service = await open()
    await expect(service.create({ shiftId: SHIFT, payment: { method: 'cash' }, lines: [] })).rejects.toMatchObject({ code: 'invalid' })
    await expect(service.create({ shiftId: SHIFT, payment: { method: 'cash' }, lines: [{ productId: FILTER, quantity: 0 }] })).rejects.toMatchObject({ code: 'invalid' })
    await expect(service.create({ shiftId: SHIFT, payment: { method: 'cash' }, lines: [{ productId: FILTER, quantity: 1 }, { productId: testId(99), quantity: 1 }] }))
      .rejects.toMatchObject({ code: 'notFound' })
    expect(await shop.outbox()).toStrictEqual([])
  })
})

describe('ReceiptService corrections', () => {
  const RECEIPT = testId(30)
  const sale = (id: number, quantity: number) => ({
    ...serverMovement(testId(id), FILTER, -quantity),
    unitPriceMinor: 25_000,
    sourceType: 'receipt',
    sourceId: RECEIPT,
  })

  // A receipt of 2 × 250,00, paid in cash, and 5 filters received before.
  const corrections = async (role: 'admin' | 'staff' = 'admin') => {
    shop = createTestShop(role)
    await shop.seed({
      settings: serverSettings({ shiftsEnabled: true }),
      registers: [serverRegister(REGISTER)],
      shifts: [serverShift(REGISTER)],
      products: [serverProduct(FILTER)],
      movements: [serverMovement(testId(20), FILTER, 5), sale(31, 1), sale(32, 1)],
      receipts: [serverReceipt(RECEIPT, REGISTER)],
    })
    return new ReceiptService(shop.access, new ShiftService(shop.access))
  }

  it('corrects how a receipt was paid, its total staying what was due', async () => {
    const service = await corrections()
    await expect(service.correctPayments(RECEIPT, { method: 'split', cardMinor: 50_001 })).rejects.toMatchObject({ code: 'cardTooLarge' })
    await service.correctPayments(RECEIPT, { method: 'split', cardMinor: 20_000 })
    expect(await shop.outbox()).toMatchObject([{
      type: 'receipt.correctPayments',
      payload: { id: RECEIPT, payments: { cashMinor: 30_000, cardMinor: 20_000, transferMinor: 0 } },
    }])
  })

  it('sends nothing when the payments stay as they were', async () => {
    const service = await corrections()
    await service.correctPayments(RECEIPT, { method: 'cash' })
    expect(await shop.outbox()).toStrictEqual([])
  })

  it('cancels a receipt: its sales come back at the receipt\'s time, under the ids every device derives', async () => {
    const service = await corrections()
    await service.cancel(RECEIPT)

    expect(await shop.outbox()).toMatchObject([{
      type: 'receipt.cancel',
      payload: {
        id: RECEIPT,
        cancelledAt: TEST_NOW,
        occurredAt: '2026-11-22T09:00:00.000Z',
        lines: [
          { id: cancelMovementId(testId(31)), saleMovementId: testId(31), productId: FILTER, quantityDelta: 1, unitPriceMinor: 25_000 },
          { id: cancelMovementId(testId(32)), saleMovementId: testId(32), productId: FILTER, quantityDelta: 1, unitPriceMinor: 25_000 },
        ],
      },
    }])
    const products = await new ProductService(shop.access).list()
    expect(products.find((row) => row.id === FILTER)?.quantity).toBe(5)
    await expect(service.cancel(RECEIPT)).rejects.toMatchObject({ code: 'notFound' })
    await expect(service.correctPayments(RECEIPT, { method: 'card' })).rejects.toMatchObject({ code: 'notFound' })
  })

  it('cancels a receipt not synced yet, its lines included', async () => {
    const service = await corrections()
    const id = await service.create({ shiftId: SHIFT, payment: { method: 'cash' }, lines: [{ productId: FILTER, quantity: 3 }] })
    await service.cancel(id)
    const products = await new ProductService(shop.access).list()
    expect(products.find((row) => row.id === FILTER)?.quantity).toBe(3)
  })

  it('refuses staff', async () => {
    const service = await corrections('staff')
    await expect(service.correctPayments(RECEIPT, { method: 'card' })).rejects.toMatchObject({ code: 'forbidden' })
    await expect(service.cancel(RECEIPT)).rejects.toMatchObject({ code: 'forbidden' })
    expect(await shop.outbox()).toStrictEqual([])
  })
})
