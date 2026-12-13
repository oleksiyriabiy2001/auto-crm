import { afterEach, describe, expect, it, vi } from 'vitest'

import { CategoryService } from './category.service'
import { ProductService } from './product.service'
import { ReceiptService } from './receipt.service'
import { RefundService } from './refund.service'
import { ReportService } from './report.service'
import { ShiftService } from './shift.service'
import { StockService } from './stock.service'
import type { TestShop } from './test-shop'
import { createTestShop, serverMovement, serverProduct, serverRegister, serverSettings, serverShift, testId } from './test-shop'

// The real gateway reads Vite env vars and `window`, which tests don't have.
vi.mock('@/gateway', () => ({ gateway: {} }))

const FILTER = testId(1)

let shop: TestShop

afterEach(() => {
  shop.db.close()
})

const reports = () => new ReportService(shop.access, new ProductService(shop.access), new CategoryService(shop.access))

describe('ReportService', () => {
  it('loads products with their stock and the whole ledger, the user\'s unsynced movements included', async () => {
    shop = createTestShop('admin')
    await shop.seed({ products: [serverProduct(FILTER)], movements: [serverMovement(testId(30), FILTER, 5)] })
    await new StockService(shop.access).recordMovement({ productId: FILTER, type: 'sale', quantity: 2, note: null })

    const data = await reports().load()
    expect(data.products.map((product) => [product.id, product.quantity])).toStrictEqual([[FILTER, 3]])
    expect(data.movements.map((movement) => movement.quantityDelta).sort()).toStrictEqual([-2, 5])
    expect(data.categories).toStrictEqual([])
  })

  it('also loads deleted products, so a day\'s sales of a product deleted since still show', async () => {
    shop = createTestShop('admin')
    await shop.seed({ products: [serverProduct(FILTER), serverProduct(testId(2), { name: 'Старий ремінь', deletedAt: '2026-12-05T15:00:00.000Z' })] })

    const data = await reports().load()
    expect(data.products.map((product) => product.id)).toStrictEqual([FILTER])
    expect(data.deletedProducts.map((product) => product.name)).toStrictEqual(['Старий ремінь'])
  })

  it('passes on the shop\'s default low-stock threshold, none before the first pull', async () => {
    shop = createTestShop('admin')
    expect((await reports().load()).defaultMinStock).toBeNull()
    await shop.seed({ settings: serverSettings({ defaultMinStock: 3 }) })
    expect((await reports().load()).defaultMinStock).toBe(3)
  })

  it('passes on receipts\' discounts, unsynced ones included', async () => {
    shop = createTestShop('admin')
    await shop.seed({
      settings: serverSettings({ shiftsEnabled: true }),
      registers: [serverRegister(testId(40))],
      shifts: [serverShift(testId(40))],
      products: [serverProduct(FILTER)],
    })
    expect((await reports().load()).discounts).toStrictEqual([])

    await new ReceiptService(shop.access, new ShiftService(shop.access)).create({
      shiftId: serverShift(testId(40)).id,
      payment: { method: 'cash' },
      discountMinor: 2_000,
      lines: [{ productId: FILTER, quantity: 1 }],
    })
    expect((await reports().load()).discounts).toStrictEqual([{ occurredAt: '2026-11-22T10:00:00.000Z', discountMinor: 2_000 }])

    await new RefundService(shop.access, new ShiftService(shop.access)).create({
      shiftId: serverShift(testId(40)).id,
      method: 'card',
      amountMinor: 1_500,
      lines: [{ productId: FILTER, quantity: 1 }],
    })
    expect((await reports().load()).refunds).toStrictEqual([{ occurredAt: '2026-11-22T10:00:00.000Z', refundMinor: 1_500 }])
  })

  it('is for roles that may see reports only', async () => {
    shop = createTestShop('staff')
    await expect(reports().load()).rejects.toMatchObject({ code: 'forbidden' })
  })
})
