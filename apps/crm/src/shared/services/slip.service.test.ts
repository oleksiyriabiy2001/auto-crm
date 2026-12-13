import { shiftId } from '@auto-crm/core'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ReceiptService } from './receipt.service'
import { RefundService } from './refund.service'
import { ShiftService } from './shift.service'
import { SlipService } from './slip.service'
import type { TestShop } from './test-shop'
import { createTestShop, serverProduct, serverRegister, serverSettings, serverShift, TEST_NOW, TEST_USER, testId } from './test-shop'

// The real gateway reads Vite env vars and `window`, which tests don't have.
vi.mock('@/gateway', () => ({ gateway: {} }))

const REGISTER = testId(1)
const SHIFT = shiftId(REGISTER, '2026-11-22')
const FILTER = testId(10)
const OIL = testId(11)
const UNPRICED = testId(12)

let shop: TestShop

afterEach(() => {
  shop.db.close()
})

const open = async (settings = true) => {
  shop = createTestShop('staff')
  await shop.seed({
    ...(settings ? { settings: serverSettings({ shiftsEnabled: true, address: 'вул. Січових Стрільців, 1', taxId: '1234567890' }) } : {}),
    registers: [serverRegister(REGISTER)],
    shifts: [serverShift(REGISTER)],
    products: [
      serverProduct(FILTER, { name: 'Фільтр', salePriceMinor: 29_000 }),
      serverProduct(OIL, { name: 'Олива', unit: 'l', salePriceMinor: 36_000 }),
      serverProduct(UNPRICED, { name: 'Без ціни', salePriceMinor: null }),
    ],
  })
  const shifts = new ShiftService(shop.access)
  return { slips: new SlipService(shop.access), receipts: new ReceiptService(shop.access, shifts), refunds: new RefundService(shop.access, shifts) }
}

describe('SlipService', () => {
  it('prints a sale not synced yet: the shop, the register, each line by name, the discount and how it was paid', async () => {
    const { slips, receipts } = await open()
    const id = await receipts.create({
      shiftId: SHIFT,
      payment: { method: 'split', cardMinor: 20_000 },
      discountMinor: 4_000,
      lines: [{ productId: OIL, quantity: 1.5 }, { productId: UNPRICED, quantity: 1 }],
    })

    expect(await slips.receipt(id)).toStrictEqual({
      kind: 'receipt',
      occurredAt: TEST_NOW,
      sellerId: TEST_USER,
      shop: { displayName: 'Автозапчастини', legalName: null, address: 'вул. Січових Стрільців, 1', phone: null, taxId: '1234567890' },
      registerName: 'Каса 1',
      lines: [
        { productId: OIL, name: 'Олива', unit: 'l', quantity: 1.5, unitPriceMinor: 36_000, totalMinor: 54_000 },
        { productId: UNPRICED, name: 'Без ціни', unit: 'pcs', quantity: 1, unitPriceMinor: null, totalMinor: null },
      ],
      subtotalMinor: 54_000,
      discountMinor: 4_000,
      dueMinor: 50_000,
      payments: { cashMinor: 30_000, cardMinor: 20_000, transferMinor: 0 },
    })
  })

  it('prints a refund with the money given back', async () => {
    const { slips, refunds } = await open()
    const id = await refunds.create({ shiftId: SHIFT, method: 'card', amountMinor: 25_000, lines: [{ productId: FILTER, quantity: 1 }] })

    expect(await slips.refund(id)).toMatchObject({
      kind: 'refund',
      lines: [{ name: 'Фільтр', quantity: 1, unitPriceMinor: 29_000, totalMinor: 29_000 }],
      dueMinor: 25_000,
      payments: { cashMinor: 0, cardMinor: 25_000, transferMinor: 0 },
    })
  })

  it('has no shop details before the settings were pulled', async () => {
    const { slips, receipts } = await open(false)
    await shop.seed({ settings: serverSettings({ shiftsEnabled: true }) })
    const id = await receipts.create({ shiftId: SHIFT, payment: { method: 'cash' }, lines: [{ productId: FILTER, quantity: 1 }] })
    await shop.db.shopSettings.clear()
    expect((await slips.receipt(id)).shop).toBeNull()
  })

  it('refuses a receipt or refund it does not know', async () => {
    const { slips } = await open()
    await expect(slips.receipt(testId(99))).rejects.toMatchObject({ code: 'notFound' })
    await expect(slips.refund(testId(99))).rejects.toMatchObject({ code: 'notFound' })
  })
})
