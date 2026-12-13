import { describe, expect, it } from 'vitest'

import type { AuditLogEntry, CashEntry, PaymentMethod, Payments, Receipt, Refund, Shift } from './entities'
import type { ReceiptLine } from './shifts'
import { cancelMovementId, isLateSale, paymentMethodsUsed, receiptDue, receiptSlip, receiptSubtotal, refundSlip, shiftCashEntries, shiftCorrections, shiftId, shiftReceipts, shiftRefunds, shiftReport, shiftState } from './shifts'

const KYIV = 'Europe/Kyiv'
const id = (n: number) => `0190a5d0-0000-7000-8000-${String(n).padStart(12, '0')}`
const REGISTER = id(1)
const OTHER_REGISTER = id(2)
const OLENA = id(101)
const ANDRIY = id(102)

const shift = (fields: Partial<Shift> = {}): Shift => ({
  id: shiftId(REGISTER, '2026-12-12'),
  tenantId: id(900),
  createdAt: '2026-12-12T06:00:00.000Z',
  updatedAt: '2026-12-12T06:00:00.000Z',
  deletedAt: null,
  version: 1,
  registerId: REGISTER,
  day: '2026-12-12',
  openedAt: '2026-12-12T06:00:00.000Z',
  openedBy: OLENA,
  openingCashMinor: 50_000,
  currency: 'UAH',
  closedAt: null,
  closedBy: null,
  closingCashMinor: null,
  ...fields,
})

// All of a receipt's amount due, paid one way.
const paid = (method: PaymentMethod, amountMinor: number): Payments => ({
  cashMinor: method === 'cash' ? amountMinor : 0,
  cardMinor: method === 'card' ? amountMinor : 0,
  transferMinor: method === 'transfer' ? amountMinor : 0,
})

const receipt = (n: number, payments: Payments, createdBy: string, occurredAt = '2026-12-12T10:00:00.000Z', shiftOf = shift(), discountMinor = 0): Receipt => ({
  id: id(n),
  tenantId: id(900),
  createdAt: occurredAt,
  updatedAt: occurredAt,
  deletedAt: null,
  version: 1,
  shiftId: shiftOf.id,
  payments,
  discountMinor,
  currency: 'UAH',
  occurredAt,
  createdBy,
  cancelledAt: null,
  cancelledBy: null,
})

let lineNumber = 1000
const line = (receiptId: string, productId: string, quantity: number, unitPriceMinor: number | null): ReceiptLine => ({
  id: id(lineNumber++),
  type: 'sale',
  productId,
  quantityDelta: -quantity,
  unitPriceMinor,
  sourceType: 'receipt',
  sourceId: receiptId,
})

describe('shiftId', () => {
  it('is the same for a register and day on every device', () => {
    expect(shiftId(REGISTER, '2026-12-12')).toBe(shiftId(REGISTER, '2026-12-12'))
    expect(shiftId(REGISTER, '2026-12-12')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })

  it('differs by register and by day', () => {
    const ids = new Set([
      shiftId(REGISTER, '2026-12-12'),
      shiftId(REGISTER, '2026-12-13'),
      shiftId(OTHER_REGISTER, '2026-12-12'),
    ])
    expect(ids.size).toBe(3)
  })
})

describe('shiftState', () => {
  it('is open on its day until closed', () => {
    expect(shiftState(shift(), '2026-12-12')).toBe('open')
    expect(shiftState(shift({ closedAt: '2026-12-12T18:00:00.000Z' }), '2026-12-12')).toBe('closed')
  })

  it('counts as closed at midnight when nobody closed it', () => {
    expect(shiftState(shift(), '2026-12-13')).toBe('closedAtMidnight')
    expect(shiftState(shift({ closedAt: '2026-12-13T08:00:00.000Z' }), '2026-12-13')).toBe('closed')
  })
})

describe('isLateSale', () => {
  const closed = shift({ closedAt: '2026-12-12T18:00:00Z' })

  it('is a sale after the close, whatever the timestamps\' precision', () => {
    expect(isLateSale('2026-12-12T17:59:59.999999Z', closed, KYIV)).toBe(false)
    expect(isLateSale('2026-12-12T18:00:00.000001Z', closed, KYIV)).toBe(true)
  })

  it('is a sale on a later shop day, even into a shift nobody closed', () => {
    // 21:30 UTC on the 12th is 23:30 in Kyiv; 22:30 UTC is past midnight there.
    expect(isLateSale('2026-12-12T21:30:00.000Z', shift(), KYIV)).toBe(false)
    expect(isLateSale('2026-12-12T22:30:00.000Z', shift(), KYIV)).toBe(true)
  })
})

describe('shiftReport', () => {
  const OIL = id(201)
  const FILTER = id(202)

  it('adds up revenue by payment method, seller and product, and compares the cash', () => {
    const closed = shift({ closedAt: '2026-12-12T18:00:00.000Z', closingCashMinor: 79_000 })
    const receipts = [
      receipt(11, paid('cash', 54_000), OLENA, '2026-12-12T09:00:00.000Z', closed),
      receipt(12, paid('card', 58_000), ANDRIY, '2026-12-12T11:00:00.000Z', closed),
      receipt(13, paid('cash', 18_000), ANDRIY, '2026-12-12T12:00:00.000Z', closed),
      // After the close: revenue, but not in the cash the seller counted.
      receipt(14, paid('cash', 29_000), OLENA, '2026-12-12T18:30:00.000Z', closed),
      // Another register's shift: left out.
      receipt(15, paid('cash', 360_000), OLENA, '2026-12-12T10:00:00.000Z', shift({ id: shiftId(OTHER_REGISTER, '2026-12-12') })),
    ]
    const lines = [
      line(id(11), OIL, 1.5, 36_000), // 540,00
      line(id(11), FILTER, 1, null), // unpriced
      line(id(12), FILTER, 2, 29_000), // 580,00
      line(id(13), OIL, 0.5, 36_000), // 180,00
      line(id(14), FILTER, 1, 29_000), // 290,00, late
      line(id(15), OIL, 10, 36_000),
      { ...line(id(13), OIL, 9, 36_000), sourceType: null, sourceId: null }, // not a receipt's line
    ]

    expect(shiftReport(closed, receipts, lines, '2026-12-12', KYIV)).toStrictEqual({
      state: 'closed',
      receiptCount: 4,
      revenueMinor: 159_000,
      discountMinor: 0,
      refundMinor: 0,
      unpricedLines: 1,
      byPaymentMethod: { cash: 101_000, card: 58_000, transfer: 0 },
      bySeller: [
        { sellerId: OLENA, receiptCount: 2, revenueMinor: 83_000, discountMinor: 0, refundMinor: 0 },
        { sellerId: ANDRIY, receiptCount: 2, revenueMinor: 76_000, discountMinor: 0, refundMinor: 0 },
      ],
      products: [
        { productId: FILTER, quantity: 4, revenueMinor: 87_000 },
        { productId: OIL, quantity: 2, revenueMinor: 72_000 },
      ],
      // 500,00 opening + 540,00 + 180,00 in cash before the close.
      cashInMinor: 0,
      cashOutMinor: 0,
      expectedCashMinor: 122_000,
      countedCashMinor: 79_000,
      differenceMinor: -43_000,
      lateReceiptIds: [id(14)],
      lateRefundIds: [],
    })
  })

  it('takes each receipt\'s discount off revenue, payments and expected cash, and adds it up per seller', () => {
    const closed = shift({ closedAt: '2026-12-12T18:00:00.000Z', closingCashMinor: 100_000 })
    const receipts = [
      receipt(11, paid('cash', 50_000), OLENA, '2026-12-12T09:00:00.000Z', closed, 4_000),
      receipt(12, paid('card', 55_000), ANDRIY, '2026-12-12T11:00:00.000Z', closed, 3_000),
      // After the close: its discount counts, its cash is not expected.
      receipt(13, paid('cash', 28_000), OLENA, '2026-12-12T18:30:00.000Z', closed, 1_000),
    ]
    const lines = [
      line(id(11), OIL, 1.5, 36_000), // 540,00
      line(id(12), FILTER, 2, 29_000), // 580,00
      line(id(13), FILTER, 1, 29_000), // 290,00
    ]

    expect(shiftReport(closed, receipts, lines, '2026-12-12', KYIV)).toMatchObject({
      revenueMinor: 133_000,
      discountMinor: 8_000,
      byPaymentMethod: { cash: 78_000, card: 55_000, transfer: 0 },
      bySeller: [
        { sellerId: OLENA, receiptCount: 2, revenueMinor: 78_000, discountMinor: 5_000 },
        { sellerId: ANDRIY, receiptCount: 1, revenueMinor: 55_000, discountMinor: 3_000 },
      ],
      // Products stay at the prices sold at.
      products: [
        { productId: FILTER, quantity: 3, revenueMinor: 87_000 },
        { productId: OIL, quantity: 1.5, revenueMinor: 54_000 },
      ],
      // 500,00 opening + 540,00 − 40,00 in cash before the close.
      expectedCashMinor: 100_000,
      differenceMinor: 0,
    })
  })

  it('splits a receipt paid in parts across its methods; only the cash part is expected in the drawer', () => {
    const receipts = [receipt(31, { cashMinor: 40_000, cardMinor: 60_000, transferMinor: 0 }, OLENA)]
    const lines = [line(id(31), OIL, 1, 100_000)]
    expect(shiftReport(shift(), receipts, lines, '2026-12-12', KYIV)).toMatchObject({
      revenueMinor: 100_000,
      byPaymentMethod: { cash: 40_000, card: 60_000, transfer: 0 },
      // 500,00 opening + 400,00 in cash.
      expectedCashMinor: 90_000,
    })
  })

  it('has no difference until the cash is counted, and says when midnight closed it', () => {
    const report = shiftReport(shift(), [], [], '2026-12-13', KYIV)
    expect(report).toMatchObject({ state: 'closedAtMidnight', receiptCount: 0, expectedCashMinor: 50_000, countedCashMinor: null, differenceMinor: null })
  })

  it('rounds each line like the daily report', () => {
    const receipts = [receipt(21, paid('cash', 68), OLENA)]
    // 0.333 l at 1,01 per litre is 33.633 kopiykas: 34 for each line.
    const lines = [line(id(21), OIL, 0.333, 101), line(id(21), OIL, 0.333, 101)]
    expect(shiftReport(shift(), receipts, lines, '2026-12-12', KYIV)).toMatchObject({
      revenueMinor: 68,
      products: [{ productId: OIL, quantity: 0.666, revenueMinor: 68 }],
    })
  })
})

describe('receiptSubtotal', () => {
  it('adds up the priced lines, each rounded, and nothing for a line without a price', () => {
    expect(receiptSubtotal([
      { quantityDelta: -2, unitPriceMinor: 29_000 },
      { quantityDelta: -0.333, unitPriceMinor: 101 }, // 33.633: 34
      { quantityDelta: -1, unitPriceMinor: null },
    ])).toBe(58_034)
    expect(receiptSubtotal([])).toBe(0)
  })
})

const refund = (n: number, payments: Payments, createdBy: string, occurredAt: string, shiftOf = shift()): Refund => ({
  id: id(n),
  tenantId: id(900),
  createdAt: occurredAt,
  updatedAt: occurredAt,
  deletedAt: null,
  version: 1,
  shiftId: shiftOf.id,
  payments,
  currency: 'UAH',
  occurredAt,
  createdBy,
})

describe('shiftReport with refunds', () => {
  const OIL = id(201)

  it('takes refunds off revenue and their method, and a cash refund before the close off the expected cash', () => {
    const closed = shift({ closedAt: '2026-12-12T18:00:00.000Z', closingCashMinor: 79_000 })
    const receipts = [receipt(41, paid('cash', 54_000), OLENA, '2026-12-12T09:00:00.000Z', closed)]
    const refunds = [
      refund(51, paid('cash', 25_000), ANDRIY, '2026-12-12T12:00:00.000Z', closed),
      // After the close: refunded, but not out of the cash counted.
      refund(52, paid('card', 10_000), OLENA, '2026-12-12T18:30:00.000Z', closed),
      // Another register's shift: left out.
      refund(53, paid('cash', 99_000), OLENA, '2026-12-12T12:00:00.000Z', shift({ id: shiftId(OTHER_REGISTER, '2026-12-12') })),
    ]
    expect(shiftReport(closed, receipts, [line(id(41), OIL, 1.5, 36_000)], '2026-12-12', KYIV, refunds)).toMatchObject({
      receiptCount: 1,
      revenueMinor: 19_000,
      refundMinor: 35_000,
      byPaymentMethod: { cash: 29_000, card: -10_000, transfer: 0 },
      bySeller: [
        { sellerId: OLENA, receiptCount: 1, revenueMinor: 44_000, refundMinor: 10_000 },
        { sellerId: ANDRIY, receiptCount: 0, revenueMinor: -25_000, refundMinor: 25_000 },
      ],
      // 500,00 opening + 540,00 sold − 250,00 refunded, all in cash.
      expectedCashMinor: 79_000,
      differenceMinor: 0,
      lateRefundIds: [id(52)],
    })
  })
})

describe('shiftRefunds', () => {
  it('lists the shift\'s refunds oldest first, with the goods brought back and a late mark', () => {
    const closed = shift({ closedAt: '2026-12-12T18:00:00.000Z', closingCashMinor: 0 })
    const refunds = [
      refund(52, paid('card', 10_000), OLENA, '2026-12-12T18:30:00.000Z', closed),
      refund(51, paid('cash', 25_000), ANDRIY, '2026-12-12T12:00:00.000Z', closed),
    ]
    const lines = [
      { id: id(61), type: 'return' as const, productId: id(201), quantityDelta: 1, unitPriceMinor: 29_000, sourceType: 'refund', sourceId: id(51) },
      { id: id(62), type: 'return' as const, productId: id(202), quantityDelta: 2, unitPriceMinor: null, sourceType: 'refund', sourceId: id(52) },
      // A sale's line: not a refund's.
      { id: id(63), type: 'sale' as const, productId: id(201), quantityDelta: -1, unitPriceMinor: 29_000, sourceType: 'receipt', sourceId: id(51) },
    ]
    expect(shiftRefunds(closed, refunds, lines, KYIV)).toStrictEqual([
      { refund: refunds[1], lines: [{ productId: id(201), quantity: 1, unitPriceMinor: 29_000 }], totalMinor: 25_000, late: false },
      { refund: refunds[0], lines: [{ productId: id(202), quantity: 2, unitPriceMinor: null }], totalMinor: 10_000, late: true },
    ])
  })
})

describe('shiftReceipts', () => {
  const OIL = id(201)
  const FILTER = id(202)

  it('lists the shift\'s receipts oldest first, with their lines, totals and a late mark', () => {
    const closed = shift({ closedAt: '2026-12-12T18:00:00.000Z', closingCashMinor: 0 })
    const receipts = [
      receipt(12, paid('card', 58_000), OLENA, '2026-12-12T18:30:00.000Z', closed),
      receipt(11, paid('cash', 50_000), ANDRIY, '2026-12-12T09:00:00.000Z', closed, 4_000),
      // Another register's shift: left out.
      receipt(13, paid('cash', 36_000), OLENA, '2026-12-12T10:00:00.000Z', shift({ id: shiftId(OTHER_REGISTER, '2026-12-12') })),
    ]
    const lines = [
      line(id(11), OIL, 1.5, 36_000), // 540,00
      line(id(11), FILTER, 1, null),
      line(id(12), FILTER, 2, 29_000), // 580,00
      line(id(13), OIL, 1, 36_000),
    ]

    expect(shiftReceipts(closed, receipts, lines, KYIV)).toStrictEqual([
      {
        receipt: receipts[1],
        lines: [
          { movementId: lines[0]?.id, productId: OIL, quantity: 1.5, unitPriceMinor: 36_000 },
          { movementId: lines[1]?.id, productId: FILTER, quantity: 1, unitPriceMinor: null },
        ],
        subtotalMinor: 54_000,
        totalMinor: 50_000,
        late: false,
        cancelled: false,
      },
      {
        receipt: receipts[0],
        lines: [{ movementId: lines[2]?.id, productId: FILTER, quantity: 2, unitPriceMinor: 29_000 }],
        subtotalMinor: 58_000,
        totalMinor: 58_000,
        late: true,
        cancelled: false,
      },
    ])
  })

  it('is empty for a shift with no receipts', () => {
    expect(shiftReceipts(shift(), [], [], KYIV)).toStrictEqual([])
  })
})

describe('receiptDue and paymentMethodsUsed', () => {
  it('is the priced lines less the discount', () => {
    expect(receiptDue([{ quantityDelta: -2, unitPriceMinor: 29_000 }, { quantityDelta: -1, unitPriceMinor: null }], 8_000)).toBe(50_000)
  })

  it('names the methods a receipt was paid with, in a fixed order', () => {
    expect(paymentMethodsUsed({ cashMinor: 0, cardMinor: 29_000, transferMinor: 0 })).toStrictEqual(['card'])
    expect(paymentMethodsUsed({ cashMinor: 1, cardMinor: 2, transferMinor: 3 })).toStrictEqual(['cash', 'card', 'transfer'])
    expect(paymentMethodsUsed({ cashMinor: 0, cardMinor: 0, transferMinor: 0 })).toStrictEqual([])
  })
})

describe('cancelMovementId', () => {
  it('is the same for a sale on every device, and differs by sale', () => {
    expect(cancelMovementId(id(1))).toBe(cancelMovementId(id(1)))
    expect(cancelMovementId(id(1))).not.toBe(cancelMovementId(id(2)))
    expect(cancelMovementId(id(1))).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })
})

const cashEntry = (n: number, kind: CashEntry['kind'], amountMinor: number, occurredAt: string, shiftOf = shift()): CashEntry => ({
  id: id(n),
  tenantId: id(900),
  createdAt: occurredAt,
  updatedAt: occurredAt,
  deletedAt: null,
  version: 1,
  shiftId: shiftOf.id,
  kind,
  amountMinor,
  note: 'Постачальнику',
  currency: 'UAH',
  occurredAt,
  createdBy: OLENA,
})

describe('shiftReport with corrections and cash entries', () => {
  const OIL = id(201)

  it('leaves a cancelled receipt out of every figure', () => {
    const closed = shift({ closedAt: '2026-12-12T18:00:00.000Z', closingCashMinor: 79_000 })
    const kept = receipt(11, paid('cash', 29_000), OLENA, '2026-12-12T09:00:00.000Z', closed)
    const cancelled = { ...receipt(12, paid('cash', 36_000), ANDRIY, '2026-12-12T10:00:00.000Z', closed), cancelledAt: '2026-12-12T19:00:00.000Z', cancelledBy: OLENA }
    const sold = line(id(12), OIL, 1, 36_000)
    const lines = [
      line(id(11), OIL, 1, 29_000),
      sold,
      // The cancel brought the goods back: not a sale.
      { ...sold, id: cancelMovementId(sold.id), type: 'cancel' as const, quantityDelta: 1 },
    ]

    expect(shiftReport(closed, [kept, cancelled], lines, '2026-12-12', KYIV)).toMatchObject({
      receiptCount: 1,
      revenueMinor: 29_000,
      byPaymentMethod: { cash: 29_000, card: 0, transfer: 0 },
      bySeller: [{ sellerId: OLENA, receiptCount: 1, revenueMinor: 29_000 }],
      products: [{ productId: OIL, quantity: 1, revenueMinor: 29_000 }],
      // 500,00 opening + 290,00.
      expectedCashMinor: 79_000,
      differenceMinor: 0,
    })
  })

  it('counts cash put in and taken out in the expected cash, also after the close', () => {
    const closed = shift({ closedAt: '2026-12-12T18:00:00.000Z', closingCashMinor: 45_000 })
    const entries = [
      cashEntry(31, 'in', 10_000, '2026-12-12T08:00:00.000Z', closed),
      cashEntry(32, 'out', 20_000, '2026-12-12T12:00:00.000Z', closed),
      // Recorded after the close, about the drawer: counts too.
      cashEntry(33, 'out', 5_000, '2026-12-12T18:30:00.000Z', closed),
      // Another register's shift: left out.
      cashEntry(34, 'out', 90_000, '2026-12-12T12:00:00.000Z', shift({ id: shiftId(OTHER_REGISTER, '2026-12-12') })),
    ]

    expect(shiftReport(closed, [], [], '2026-12-12', KYIV, [], entries)).toMatchObject({
      revenueMinor: 0,
      cashInMinor: 10_000,
      cashOutMinor: 25_000,
      // 500,00 + 100,00 − 250,00.
      expectedCashMinor: 35_000,
      differenceMinor: 10_000,
    })
  })
})

describe('shiftReceipts with a cancelled receipt', () => {
  it('marks it cancelled and keeps its sale lines, not the cancels', () => {
    const cancelled = { ...receipt(12, paid('cash', 36_000), ANDRIY), cancelledAt: '2026-12-12T19:00:00.000Z', cancelledBy: OLENA }
    const sold = line(id(12), id(201), 1, 36_000)
    const lines = [sold, { ...sold, id: cancelMovementId(sold.id), type: 'cancel' as const, quantityDelta: 1 }]

    expect(shiftReceipts(shift(), [cancelled], lines, KYIV)).toStrictEqual([{
      receipt: cancelled,
      lines: [{ movementId: sold.id, productId: id(201), quantity: 1, unitPriceMinor: 36_000 }],
      subtotalMinor: 36_000,
      totalMinor: 36_000,
      late: false,
      cancelled: true,
    }])
  })
})

describe('shiftCashEntries', () => {
  it('lists the shift\'s entries oldest first', () => {
    const entries = [
      cashEntry(32, 'out', 20_000, '2026-12-12T12:00:00.000Z'),
      cashEntry(31, 'in', 10_000, '2026-12-12T08:00:00.000Z'),
      cashEntry(34, 'out', 90_000, '2026-12-12T12:00:00.000Z', shift({ id: shiftId(OTHER_REGISTER, '2026-12-12') })),
    ]
    expect(shiftCashEntries(shift(), entries)).toStrictEqual([entries[1], entries[0]])
  })
})

describe('shiftCorrections', () => {
  const audit = (n: number, at: string, fields: object): AuditLogEntry => ({
    id: id(n),
    tenantId: id(900),
    actorId: OLENA,
    actorName: 'Олена',
    at,
    ...fields,
  } as AuditLogEntry)

  it('keeps what a figure was before the first correction, and who made the latest', () => {
    const SHIFT = shift().id
    const entries = [
      audit(72, '2026-12-13T10:00:00.000Z', { entity: 'shift', entityId: SHIFT, action: 'correct', changes: { openingCashMinor: { old: 40_000, new: 45_000 } } }),
      { ...audit(71, '2026-12-13T09:00:00.000Z', { entity: 'shift', entityId: SHIFT, action: 'correct', changes: { openingCashMinor: { old: 50_000, new: 40_000 }, closingCashMinor: { old: 79_000, new: 80_000 } } }), actorName: 'Андрій' },
      audit(73, '2026-12-13T11:00:00.000Z', { entity: 'receipt', entityId: id(11), action: 'correctPayments', changes: { payments: { old: paid('cash', 29_000), new: paid('card', 29_000) } } }),
      audit(74, '2026-12-13T12:00:00.000Z', { entity: 'receipt', entityId: id(12), action: 'cancel', changes: {} }),
      // Not about shifts: left out.
      audit(75, '2026-12-13T12:00:00.000Z', { entity: 'product', entityId: id(201), action: 'update', changes: { name: { old: 'A', new: 'B' } } }),
    ]

    const corrections = shiftCorrections(entries)
    expect(corrections.openingCash.get(SHIFT)).toStrictEqual({ was: 50_000, by: 'Олена', at: '2026-12-13T10:00:00.000Z' })
    expect(corrections.countedCash.get(SHIFT)).toStrictEqual({ was: 79_000, by: 'Андрій', at: '2026-12-13T09:00:00.000Z' })
    expect(corrections.payments.get(id(11))).toStrictEqual({ was: paid('cash', 29_000), by: 'Олена', at: '2026-12-13T11:00:00.000Z' })
    expect(corrections.cancelled.get(id(12))).toStrictEqual({ by: 'Олена', at: '2026-12-13T12:00:00.000Z' })
    expect(corrections.payments.size + corrections.cancelled.size).toBe(2)
  })
})

describe('receiptSlip and refundSlip', () => {
  const OIL = id(201)
  const FILTER = id(202)

  it('lists a receipt\'s sales at their prices, with the discount, what was due and how it was paid', () => {
    const payments = { cashMinor: 30_000, cardMinor: 20_000, transferMinor: 0 }
    const sold = receipt(11, payments, OLENA, '2026-12-12T09:00:00.000Z', shift(), 4_000)
    const oil = line(id(11), OIL, 1.5, 36_000)
    const lines = [
      oil,
      line(id(11), FILTER, 1, null),
      // Another receipt's line, and this one's cancel: left out.
      line(id(12), OIL, 9, 36_000),
      { ...oil, id: cancelMovementId(oil.id), type: 'cancel' as const, quantityDelta: 1.5 },
    ]

    expect(receiptSlip(sold, lines)).toStrictEqual({
      kind: 'receipt',
      occurredAt: '2026-12-12T09:00:00.000Z',
      sellerId: OLENA,
      lines: [
        { productId: OIL, quantity: 1.5, unitPriceMinor: 36_000, totalMinor: 54_000 },
        { productId: FILTER, quantity: 1, unitPriceMinor: null, totalMinor: null },
      ],
      subtotalMinor: 54_000,
      discountMinor: 4_000,
      dueMinor: 50_000,
      payments,
    })
  })

  it('lists a refund\'s goods at their prices, and the money given back as agreed', () => {
    const given = refund(51, paid('cash', 25_000), ANDRIY, '2026-12-12T12:00:00.000Z')
    const lines = [
      { id: id(61), type: 'return' as const, productId: FILTER, quantityDelta: 1, unitPriceMinor: 29_000, sourceType: 'refund', sourceId: id(51) },
      { id: id(62), type: 'sale' as const, productId: FILTER, quantityDelta: -1, unitPriceMinor: 29_000, sourceType: 'receipt', sourceId: id(51) },
    ]

    expect(refundSlip(given, lines)).toStrictEqual({
      kind: 'refund',
      occurredAt: '2026-12-12T12:00:00.000Z',
      sellerId: ANDRIY,
      lines: [{ productId: FILTER, quantity: 1, unitPriceMinor: 29_000, totalMinor: 29_000 }],
      subtotalMinor: 29_000,
      discountMinor: 0,
      dueMinor: 25_000,
      payments: paid('cash', 25_000),
    })
  })
})
