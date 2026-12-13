import { describe, expect, it } from 'vitest'

import type { DailyMovement, ReportMovement, ReportProduct } from './reports'
import {
  dailySales,
  dataQuality,
  dayInZone,
  idleStock,
  lowStock,
  movementsByPeriod,
  productsInCategory,
  slowStock,
  stockOverview,
  topMovers,
} from './reports'

const KYIV = 'Europe/Kyiv'
const id = (n: number) => `0190a5d0-0000-7000-8000-${String(n).padStart(12, '0')}`

const product = (n: number, fields: Partial<ReportProduct> = {}): ReportProduct => ({
  id: id(n),
  name: `P${String(n)}`,
  categoryId: null,
  costPriceMinor: 10_000,
  salePriceMinor: 15_000,
  minStock: null,
  quantity: 0,
  barcodes: ['4820000000017'],
  ...fields,
})

const move = (productNumber: number, type: ReportMovement['type'], quantityDelta: number, occurredAt: string): ReportMovement =>
  ({ productId: id(productNumber), type, quantityDelta, occurredAt })

describe('dayInZone', () => {
  it('gives the calendar day in Kyiv, not in UTC', () => {
    expect(dayInZone('2026-11-30T23:30:00.000Z', KYIV)).toBe('2026-12-01')
    expect(dayInZone('2026-11-30T10:00:00.000Z', KYIV)).toBe('2026-11-30')
  })
})

describe('productsInCategory', () => {
  const categories = [
    { id: id(100), parentId: null },
    { id: id(101), parentId: id(100) },
    { id: id(102), parentId: null },
  ]
  const products = [product(1, { categoryId: id(100) }), product(2, { categoryId: id(101) }), product(3, { categoryId: id(102) }), product(4)]

  it('keeps the category and its subcategories, or everything without a filter', () => {
    expect(productsInCategory(products, categories, id(100)).map((p) => p.name)).toStrictEqual(['P1', 'P2'])
    expect(productsInCategory(products, categories, null)).toHaveLength(4)
  })
})

describe('stockOverview', () => {
  it('counts products, units on hand and stock value at cost and at sale price, ignoring negative stock', () => {
    expect(stockOverview([
      product(1, { quantity: 2.5, costPriceMinor: 10_001, salePriceMinor: 15_000 }),
      product(2, { quantity: 3, costPriceMinor: null, salePriceMinor: 1_000 }),
      product(3, { quantity: -4 }),
    ])).toStrictEqual({ productCount: 3, unitsOnHand: 5.5, valueAtCostMinor: 25_003, valueAtSaleMinor: 40_500 })
  })
})

describe('lowStock', () => {
  it('lists products at or below their threshold and those out of stock, most short first', () => {
    const result = lowStock([
      product(1, { quantity: 5, minStock: 3 }),
      product(2, { quantity: 3, minStock: 3 }),
      product(3, { quantity: 0 }),
      product(4, { quantity: -2, minStock: 1 }),
      product(5, { quantity: 4 }),
    ], null)
    expect(result.map((p) => p.name)).toStrictEqual(['P4', 'P3', 'P2'])
  })

  it('uses the shop default for products without a threshold of their own', () => {
    const result = lowStock([
      product(1, { quantity: 4 }), // default 5: one short
      product(2, { quantity: 6 }), // above the default
      product(3, { quantity: 4, minStock: 2 }), // its own threshold wins
      product(4, { quantity: 1 }), // default 5: four short
    ], 5)
    expect(result.map((p) => p.name)).toStrictEqual(['P4', 'P1'])
  })
})

describe('movementsByPeriod', () => {
  const movements = [
    move(1, 'receive', 10, '2026-11-02T08:00:00.000Z'), // Monday
    move(1, 'sale', -2, '2026-11-03T08:00:00.000Z'),
    move(2, 'consume', -1.5, '2026-11-09T08:00:00.000Z'),
    move(2, 'adjustment', -1, '2026-11-09T08:00:00.000Z'), // neither received nor sold
    move(2, 'initial', 5, '2026-11-10T08:00:00.000Z'), // opening stock, not a delivery
    move(1, 'sale', -1, '2026-10-30T08:00:00.000Z'), // before the range
  ]

  it('sums received and sold or consumed per week (from Monday), with empty weeks shown', () => {
    expect(movementsByPeriod(movements, { from: '2026-11-01', to: '2026-11-22' }, 'week', KYIV)).toStrictEqual([
      { start: '2026-10-26', received: 0, outgoing: 0 },
      { start: '2026-11-02', received: 10, outgoing: 2 },
      { start: '2026-11-09', received: 0, outgoing: 1.5 },
      { start: '2026-11-16', received: 0, outgoing: 0 },
    ])
  })

  it('sums per month', () => {
    expect(movementsByPeriod(movements, { from: '2026-10-01', to: '2026-11-30' }, 'month', KYIV)).toStrictEqual([
      { start: '2026-10-01', received: 0, outgoing: 1 },
      { start: '2026-11-01', received: 10, outgoing: 3.5 },
    ])
  })
})

describe('topMovers', () => {
  it('ranks products by quantity sold or consumed in the range', () => {
    const products = [product(1), product(2), product(3)]
    const movements = [
      move(1, 'sale', -2, '2026-11-03T08:00:00.000Z'),
      move(2, 'consume', -5, '2026-11-04T08:00:00.000Z'),
      move(1, 'sale', -1, '2026-11-05T08:00:00.000Z'),
      move(3, 'sale', -9, '2026-10-01T08:00:00.000Z'), // outside
    ]
    expect(topMovers(products, movements, { from: '2026-11-01', to: '2026-11-30' }, KYIV, 10))
      .toStrictEqual([{ product: products[1], outgoing: 5 }, { product: products[0], outgoing: 3 }])
  })

  it('leaves cancelled sales out', () => {
    const products = [product(1), product(2)]
    const movements = [
      move(1, 'sale', -2, '2026-11-03T08:00:00.000Z'),
      move(1, 'cancel', 2, '2026-11-03T08:00:00.000Z'),
      move(2, 'sale', -3, '2026-11-04T08:00:00.000Z'),
      move(2, 'cancel', 1, '2026-11-04T08:00:00.000Z'),
    ]
    expect(topMovers(products, movements, { from: '2026-11-01', to: '2026-11-30' }, KYIV, 10))
      .toStrictEqual([{ product: products[1], outgoing: 2 }])
    expect(movementsByPeriod(movements, { from: '2026-11-01', to: '2026-11-08' }, 'week', KYIV))
      .toStrictEqual([{ start: '2026-10-26', received: 0, outgoing: 0 }, { start: '2026-11-02', received: 0, outgoing: 2 }])
  })
})

describe('slowStock', () => {
  it('lists products in stock with nothing sold or consumed for the given days, longest idle first', () => {
    const products = [product(1, { quantity: 2 }), product(2, { quantity: 3 }), product(3, { quantity: 1 }), product(4, { quantity: 0 })]
    const movements = [
      move(1, 'sale', -1, '2026-11-25T08:00:00.000Z'), // recent
      move(2, 'sale', -1, '2026-07-01T08:00:00.000Z'), // long ago
      move(2, 'receive', 5, '2026-11-20T08:00:00.000Z'), // a delivery is not a sale
    ]
    expect(slowStock(products, movements, 90, new Date('2026-11-30T12:00:00.000Z'))).toStrictEqual([
      { product: products[2], lastOutgoingAt: null },
      { product: products[1], lastOutgoingAt: '2026-07-01T08:00:00.000Z' },
    ])
  })
})

describe('idleStock', () => {
  const now = new Date('2026-11-30T12:00:00.000Z')
  const old = '2026-09-01T08:00:00.000Z'
  const edited = (n: number, quantity: number, updatedAt: string) => ({ ...product(n, { quantity }), updatedAt })

  it('lists products in stock with no movement of any type and no edit for the given days', () => {
    const products = [
      edited(1, 2, old), // idle, sold long ago
      edited(2, 2, old), // received recently: touched
      edited(3, 2, '2026-11-20T08:00:00.000Z'), // edited recently: touched
      edited(4, 0, old), // out of stock
      edited(5, 1, old), // idle, never sold
      edited(6, 1, old), // written off recently: touched
    ]
    const movements = [
      move(1, 'sale', -1, '2026-08-01T08:00:00.000Z'),
      move(1, 'receive', 3, '2026-08-15T08:00:00.000Z'),
      move(2, 'sale', -1, '2026-07-01T08:00:00.000Z'),
      move(2, 'receive', 5, '2026-11-25T08:00:00.000Z'),
      move(5, 'initial', 1, '2026-06-01T08:00:00.000Z'),
      move(6, 'write_off', -1, '2026-11-28T08:00:00.000Z'),
    ]
    expect(idleStock(products, movements, 30, now)).toStrictEqual([
      { product: products[4], lastSaleAt: null, lastActivityAt: old },
      { product: products[0], lastSaleAt: '2026-08-01T08:00:00.000Z', lastActivityAt: old },
    ])
  })

  it('takes the latest of the last movement and the last edit as the last activity', () => {
    const products = [edited(1, 1, '2026-08-01T08:00:00.000Z')]
    const movements = [move(1, 'receive', 1, '2026-10-01T08:00:00.000Z')]
    expect(idleStock(products, movements, 30, now)).toStrictEqual([
      { product: products[0], lastSaleAt: null, lastActivityAt: '2026-10-01T08:00:00.000Z' },
    ])
    expect(idleStock(products, movements, 90, now)).toStrictEqual([])
  })
})

describe('dataQuality', () => {
  it('lists negative stock, products without a barcode and products without a price', () => {
    const result = dataQuality([
      product(1, { quantity: -1 }),
      product(2, { barcodes: [] }),
      product(3, { salePriceMinor: null }),
      product(4),
    ])
    expect({ negative: result.negative.map((p) => p.name), noBarcode: result.noBarcode.map((p) => p.name), noPrice: result.noPrice.map((p) => p.name) })
      .toStrictEqual({ negative: ['P1'], noBarcode: ['P2'], noPrice: ['P3'] })
  })
})

describe('dailySales', () => {
  const DAY = '2026-12-05'
  const products = [product(1, { name: 'Фільтр' }), product(2, { name: 'Антифриз' }), product(3, { name: 'Ремінь' })]
  const sold = (productNumber: number, quantity: number, price: number | null, cost: number | null, occurredAt = '2026-12-05T09:00:00.000Z', type: DailyMovement['type'] = 'sale'): DailyMovement =>
    ({ productId: id(productNumber), type, quantityDelta: -quantity, occurredAt, unitPriceMinor: price, unitCostMinor: cost })

  it('sums each product\'s sales of the day at the price they were made at, sorted by name', () => {
    const result = dailySales(products, [
      sold(1, 2, 29_000, 21_000),
      sold(1, 1.5, 29_000, 21_000),
      sold(2, 1, 19_500, 15_000),
    ], DAY, KYIV)
    expect(result.sales).toStrictEqual([
      { product: products[1], unitPriceMinor: 19_500, quantity: 1, revenueMinor: 19_500, costMinor: 15_000, marginMinor: 4_500 },
      { product: products[0], unitPriceMinor: 29_000, quantity: 3.5, revenueMinor: 101_500, costMinor: 73_500, marginMinor: 28_000 },
    ])
    expect(result.totals).toStrictEqual({ revenueMinor: 121_000, discountMinor: 0, refundMinor: 0, returnedCostMinor: 0, costMinor: 88_500, marginMinor: 32_500, unpricedLines: 0, uncostedLines: 0, consumedCostMinor: 0 })
  })

  it('takes a cancelled receipt\'s sales off their lines, dropping a line left with nothing sold', () => {
    const cancelled = (productNumber: number, quantity: number, price: number | null, cost: number | null): DailyMovement =>
      ({ ...sold(productNumber, quantity, price, cost), type: 'cancel', quantityDelta: quantity })
    const result = dailySales(products, [
      sold(1, 3, 29_000, 21_000),
      cancelled(1, 1, 29_000, 21_000),
      sold(2, 1, 19_500, 15_000),
      cancelled(2, 1, 19_500, 15_000),
    ], DAY, KYIV)
    expect(result.sales).toStrictEqual([
      { product: products[0], unitPriceMinor: 29_000, quantity: 2, revenueMinor: 58_000, costMinor: 42_000, marginMinor: 16_000 },
    ])
    expect(result.totals).toMatchObject({ revenueMinor: 58_000, costMinor: 42_000, marginMinor: 16_000, refundMinor: 0 })
    expect(result.returned).toStrictEqual([])
  })

  it('takes the day\'s receipt discounts off revenue and margin, the lines staying at their prices', () => {
    const result = dailySales(products, [sold(1, 2, 29_000, 21_000)], DAY, KYIV, [
      { occurredAt: '2026-12-05T09:00:00.000Z', discountMinor: 3_000 },
      { occurredAt: '2026-12-05T21:30:00.000Z', discountMinor: 500 }, // 23:30 in Kyiv: same day
      { occurredAt: '2026-12-05T22:30:00.000Z', discountMinor: 9_999 }, // past midnight in Kyiv: next day
    ])
    expect(result.sales).toMatchObject([{ unitPriceMinor: 29_000, revenueMinor: 58_000 }])
    expect(result.totals).toMatchObject({ revenueMinor: 54_500, discountMinor: 3_500, costMinor: 42_000, marginMinor: 12_500 })
  })

  it('lists returns apart and takes the money given back off revenue and margin, the goods\' cost back on', () => {
    const returnOf = (quantity: number, sourceType: string | null): DailyMovement => ({ ...sold(1, -quantity, 29_000, 21_000), type: 'return', sourceType })
    const movements = [sold(1, 2, 29_000, 21_000), returnOf(1, null), returnOf(1, 'refund')]
    const refunds = [
      { occurredAt: '2026-12-05T12:00:00.000Z', refundMinor: 25_000 }, // edited down from 290,00
      { occurredAt: '2026-12-06T12:00:00.000Z', refundMinor: 99_000 }, // another day
    ]

    const result = dailySales(products, movements, DAY, KYIV, [], refunds)
    expect(result.returned).toStrictEqual([{ product: products[0], quantity: 2, valueMinor: 58_000, costMinor: 42_000 }])
    // A return of no refund at its price, the refund's line by the refund.
    expect(result.totals).toMatchObject({ refundMinor: 54_000, returnedCostMinor: 42_000, revenueMinor: 4_000, marginMinor: 4_000 })

    // By category, refunds can't be split: every return at its price.
    expect(dailySales(products, movements, DAY, KYIV).totals).toMatchObject({ refundMinor: 58_000, revenueMinor: 0, marginMinor: 0 })
  })

  it('splits a product sold at two prices into two rows, so the totals stay exact', () => {
    const result = dailySales(products, [sold(1, 1, 30_000, 21_000), sold(1, 1, 29_000, 21_000)], DAY, KYIV)
    expect(result.sales.map((line) => [line.unitPriceMinor, line.quantity])).toStrictEqual([[29_000, 1], [30_000, 1]])
  })

  it('counts only that calendar day in the shop\'s time zone', () => {
    const result = dailySales(products, [
      sold(1, 1, 29_000, null, '2026-12-04T22:30:00.000Z'), // 00:30 on the 5th in Kyiv
      sold(1, 5, 29_000, null, '2026-12-05T22:30:00.000Z'), // 00:30 on the 6th
    ], DAY, KYIV)
    expect(result.sales.map((line) => line.quantity)).toStrictEqual([1])
  })

  it('leaves sales without a price out of revenue and counts them, and margin needs both price and cost', () => {
    const result = dailySales(products, [sold(1, 1, null, 21_000), sold(2, 2, 19_500, null), sold(3, 1, 50_000, 40_000)], DAY, KYIV)
    expect(result.sales.map((line) => [line.product.name, line.revenueMinor, line.costMinor, line.marginMinor])).toStrictEqual([
      ['Антифриз', 39_000, null, null],
      ['Ремінь', 50_000, 40_000, 10_000],
      ['Фільтр', null, 21_000, null],
    ])
    expect(result.totals).toStrictEqual({ revenueMinor: 89_000, discountMinor: 0, refundMinor: 0, returnedCostMinor: 0, costMinor: 40_000, marginMinor: 10_000, unpricedLines: 1, uncostedLines: 1, consumedCostMinor: 0 })
  })

  it('lists parts consumed in repairs separately, at cost, and ignores every other movement type', () => {
    const result = dailySales(products, [
      sold(1, 1, 29_000, 21_000, undefined, 'consume'),
      sold(1, 2, 29_000, 21_000, undefined, 'consume'),
      sold(3, 1, null, null, undefined, 'consume'),
      { productId: id(2), type: 'receive', quantityDelta: 10, occurredAt: '2026-12-05T09:00:00.000Z', unitPriceMinor: 19_500, unitCostMinor: 15_000 },
      sold(2, 1, 19_500, 15_000, undefined, 'write_off'),
      sold(2, 1, 19_500, 15_000, undefined, 'adjustment'),
    ], DAY, KYIV)
    expect(result.sales).toStrictEqual([])
    expect(result.consumed).toStrictEqual([
      { product: products[2], quantity: 1, costMinor: null },
      { product: products[0], quantity: 3, costMinor: 63_000 },
    ])
    expect(result.totals.consumedCostMinor).toBe(63_000)
  })

  it('skips movements of products it was not given (another category)', () => {
    expect(dailySales(products.slice(0, 1), [sold(2, 1, 19_500, 15_000)], DAY, KYIV).sales).toStrictEqual([])
  })

  it('rounds each sale to whole kopiykas, as it was charged', () => {
    const result = dailySales(products, [sold(1, 0.333, 10_001, null), sold(1, 0.333, 10_001, null)], DAY, KYIV)
    expect(result.sales[0]?.revenueMinor).toBe(6_660) // 3330.333 → 3330, twice
  })
})
