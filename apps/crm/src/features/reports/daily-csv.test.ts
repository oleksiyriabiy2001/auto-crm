import { describe, expect, it } from 'vitest'

import { DAILY_CSV_HEADERS, dailyCsvRows } from './daily-csv'

const oil = { sku: 'OIL-5W30-4L', name: 'Олива моторна 5W-30, 4 л', unit: 'pcs' as const }
const bulk = { sku: null, name: '=Олива на розлив', unit: 'l' as const }

describe('dailyCsvRows', () => {
  it('writes one flat row per line, sales then repairs, dated, with amounts as Excel in Ukrainian reads them', () => {
    const rows = dailyCsvRows({
      sales: [{ product: oil, unitPriceMinor: 168_000, quantity: 2, revenueMinor: 336_000, costMinor: 250_000, marginMinor: 86_000 }],
      consumed: [{ product: bulk, quantity: 1.5, costMinor: 30_150 }],
      returned: [],
      totals: { discountMinor: 0, refundMinor: 0 },
    }, '2026-12-06')
    expect(rows).toStrictEqual([
      DAILY_CSV_HEADERS,
      ['06.12.2026', 'Продаж', 'OIL-5W30-4L', 'Олива моторна 5W-30, 4 л', '2', 'шт', '1680,00', '3360,00', '2500,00', '860,00'],
      ['06.12.2026', 'Використано в ремонті', '', '=Олива на розлив', '1,5', 'л', '', '', '301,50', ''],
    ])
  })

  it('leaves what is unknown empty, and keeps a loss as a negative margin', () => {
    const rows = dailyCsvRows({
      sales: [
        { product: oil, unitPriceMinor: null, quantity: 1, revenueMinor: null, costMinor: 125_000, marginMinor: null },
        { product: oil, unitPriceMinor: 100_000, quantity: 1, revenueMinor: 100_000, costMinor: 125_000, marginMinor: -25_000 },
      ],
      consumed: [],
      returned: [],
      totals: { discountMinor: 0, refundMinor: 0 },
    }, '2026-12-06')
    expect(rows.slice(1).map((row) => row.slice(6))).toStrictEqual([
      ['', '', '1250,00', ''],
      ['1000,00', '1000,00', '1250,00', '-250,00'],
    ])
  })

  it('adds the day\'s discounts as one negative row, so the file sums to the net figures', () => {
    const rows = dailyCsvRows({
      sales: [{ product: oil, unitPriceMinor: 168_000, quantity: 2, revenueMinor: 336_000, costMinor: 250_000, marginMinor: 86_000 }],
      consumed: [],
      returned: [],
      totals: { discountMinor: 6_000, refundMinor: 0 },
    }, '2026-12-06')
    expect(rows.at(-1)).toStrictEqual(['06.12.2026', 'Знижки', '', '', '', '', '', '-60,00', '', '-60,00'])
  })

  it('writes each returned product with the money given back negative, and what an edited refund changed', () => {
    const rows = dailyCsvRows({
      sales: [],
      consumed: [],
      returned: [{ product: oil, quantity: 1, valueMinor: 168_000, costMinor: 125_000 }],
      // Agreed at 1 500,00 rather than the 1 680,00 price.
      totals: { discountMinor: 0, refundMinor: 150_000 },
    }, '2026-12-06')
    expect(rows.slice(1)).toStrictEqual([
      ['06.12.2026', 'Повернення', 'OIL-5W30-4L', 'Олива моторна 5W-30, 4 л', '1', 'шт', '1680,00', '-1680,00', '-1250,00', '-430,00'],
      ['06.12.2026', 'Повернення: різниця сум', '', '', '', '', '', '180,00', '', '180,00'],
    ])
  })
})
