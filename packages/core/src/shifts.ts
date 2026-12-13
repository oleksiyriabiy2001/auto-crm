import { v5 } from 'uuid'

import type { PaymentMethod, Payments, Receipt, Refund, Shift, StockMovement } from './entities'
import type { Day, Id, UtcTimestamp } from './primitives'
import { dayInZone } from './reports'

// Cash registers and shifts: one shift per register per shop day.

// Fixed for good: a new namespace would give every shift a new id, so the
// same register and day would no longer meet in one shift.
const SHIFT_NAMESPACE = '649c8ab6-3376-40fb-a171-afcb6050b96a'

// The id of a register's shift on a day. Every device derives the same one,
// so two devices that open the shift offline open the same row, and the
// server re-derives it to refuse any other. A UUIDv5 (RFC 9562).
export const shiftId = (registerId: Id, day: Day): Id => v5(`${registerId}/${day}`, SHIFT_NAMESPACE)

// open: a sale can go into it. closedAtMidnight: nobody closed it, and the day
// is over, so it counts as closed with no cash counted.
export type ShiftState = 'open' | 'closed' | 'closedAtMidnight'

export const shiftState = (shift: Pick<Shift, 'day' | 'closedAt'>, today: Day): ShiftState => {
  if (shift.closedAt !== null) return 'closed'
  return shift.day < today ? 'closedAtMidnight' : 'open'
}

// Microseconds since 1970. Server timestamps carry microseconds, which Date
// drops, so they are added back from the text. Fits a safe integer until 2255.
const micros = (at: UtcTimestamp): number => {
  const fraction = /\.(\d+)Z$/.exec(at)?.[1] ?? ''
  return new Date(at).getTime() * 1000 + Number(fraction.padEnd(6, '0').slice(3, 6))
}

// A sale made after its shift closed, or on a later day: the server accepts it
// (it happened), and the report shows it as "after the close".
export const isLateSale = (
  occurredAt: UtcTimestamp,
  shift: Pick<Shift, 'day' | 'closedAt'>,
  timeZone: string,
): boolean =>
  (shift.closedAt !== null && micros(occurredAt) > micros(shift.closedAt))
  || dayInZone(occurredAt, timeZone) !== shift.day

// What a shift report needs of a receipt's line: a `sale` movement whose
// source is the receipt.
export type ReceiptLine = Pick<StockMovement, 'productId' | 'quantityDelta' | 'unitPriceMinor' | 'sourceType' | 'sourceId'>

// Rounded per line, like the daily report, so the two agree.
const lineRevenue = (line: Pick<ReceiptLine, 'quantityDelta' | 'unitPriceMinor'>): number =>
  Math.round(-line.quantityDelta * (line.unitPriceMinor ?? 0))

// What a receipt's lines come to at the prices they sold at, before its
// discount. Lines without a price add nothing, so a discount can never be
// more than what was priced.
export const receiptSubtotal = (lines: readonly Pick<ReceiptLine, 'quantityDelta' | 'unitPriceMinor'>[]): number =>
  lines.reduce((sum, line) => sum + lineRevenue(line), 0)

// What the customer pays: the priced lines less the receipt's discount. Its
// payments add up to this.
export const receiptDue = (lines: readonly Pick<ReceiptLine, 'quantityDelta' | 'unitPriceMinor'>[], discountMinor: number): number =>
  receiptSubtotal(lines) - discountMinor

export const paymentsTotal = ({ cashMinor, cardMinor, transferMinor }: Payments): number => cashMinor + cardMinor + transferMinor

// The methods a receipt was paid with, in a fixed order: one, or several when
// it was paid in parts.
export const paymentMethodsUsed = (payments: Payments): PaymentMethod[] => {
  const used: PaymentMethod[] = []
  if (payments.cashMinor > 0) used.push('cash')
  if (payments.cardMinor > 0) used.push('card')
  if (payments.transferMinor > 0) used.push('transfer')
  return used
}

// Money figures are after receipts' discounts and refunds, except products',
// which are what was sold at the prices sold at: a discount is off a whole
// receipt, and a refund is money given back, not a product unsold.
export interface ShiftReport {
  state: ShiftState
  receiptCount: number
  revenueMinor: number
  discountMinor: number
  refundMinor: number
  // Lines without a price are counted here, not guessed.
  unpricedLines: number
  byPaymentMethod: Record<PaymentMethod, number>
  // Most revenue first.
  bySeller: { sellerId: Id, receiptCount: number, revenueMinor: number, discountMinor: number, refundMinor: number }[]
  // Most sold first.
  products: { productId: Id, quantity: number, revenueMinor: number }[]
  // The opening cash plus the cash parts of sales, less the cash refunds,
  // made before the close. A late sale's or refund's money moved after the
  // count, so it is left out here.
  expectedCashMinor: number
  countedCashMinor: number | null
  // Counted minus expected: negative is a shortage. Null until counted.
  differenceMinor: number | null
  lateReceiptIds: Id[]
  lateRefundIds: Id[]
}

// One shift's report, from the shift's receipts and their lines, and its
// refunds. Receipts, refunds and lines of other shifts may be passed in; they
// are left out.
export const shiftReport = (
  shift: Shift,
  receipts: readonly Receipt[],
  lines: readonly ReceiptLine[],
  today: Day,
  timeZone: string,
  refunds: readonly Refund[] = [],
): ShiftReport => {
  const own = receipts.filter((receipt) => receipt.shiftId === shift.id)
  const ownIds = new Set(own.map((receipt) => receipt.id))
  const linesOf = new Map<Id, ReceiptLine[]>()
  for (const line of lines) {
    if (line.sourceType !== 'receipt' || line.sourceId === null || !ownIds.has(line.sourceId)) continue
    linesOf.set(line.sourceId, [...linesOf.get(line.sourceId) ?? [], line])
  }

  const byPaymentMethod: Record<PaymentMethod, number> = { cash: 0, card: 0, transfer: 0 }
  const sellers = new Map<Id, ShiftReport['bySeller'][number]>()
  const sellerOf = (id: Id) => sellers.get(id) ?? { sellerId: id, receiptCount: 0, revenueMinor: 0, discountMinor: 0, refundMinor: 0 }
  const products = new Map<Id, { productId: Id, quantity: number, revenueMinor: number }>()
  const lateReceiptIds: Id[] = []
  const lateRefundIds: Id[] = []
  let revenueMinor = 0
  let discountMinor = 0
  let refundMinor = 0
  let unpricedLines = 0
  let cashBeforeCloseMinor = 0

  for (const receipt of own) {
    const receiptLines = linesOf.get(receipt.id) ?? []
    const total = receiptDue(receiptLines, receipt.discountMinor)
    const { cashMinor, cardMinor, transferMinor } = receipt.payments
    const late = isLateSale(receipt.occurredAt, shift, timeZone)
    // Only the cash part went into the drawer.
    if (late) lateReceiptIds.push(receipt.id)
    else cashBeforeCloseMinor += cashMinor

    revenueMinor += total
    discountMinor += receipt.discountMinor
    byPaymentMethod.cash += cashMinor
    byPaymentMethod.card += cardMinor
    byPaymentMethod.transfer += transferMinor
    const seller = sellerOf(receipt.createdBy)
    sellers.set(receipt.createdBy, {
      ...seller,
      receiptCount: seller.receiptCount + 1,
      revenueMinor: seller.revenueMinor + total,
      discountMinor: seller.discountMinor + receipt.discountMinor,
    })

    for (const line of receiptLines) {
      if (line.unitPriceMinor === null) unpricedLines += 1
      const product = products.get(line.productId) ?? { productId: line.productId, quantity: 0, revenueMinor: 0 }
      // Quantities have three decimals: summed in thousandths, like sumStock.
      const quantity = Math.round((product.quantity - line.quantityDelta) * 1000) / 1000
      products.set(line.productId, { ...product, quantity, revenueMinor: product.revenueMinor + lineRevenue(line) })
    }
  }

  for (const refund of refunds) {
    if (refund.shiftId !== shift.id) continue
    const amount = paymentsTotal(refund.payments)
    const { cashMinor, cardMinor, transferMinor } = refund.payments
    // Only the cash part came out of the drawer.
    if (isLateSale(refund.occurredAt, shift, timeZone)) lateRefundIds.push(refund.id)
    else cashBeforeCloseMinor -= cashMinor

    revenueMinor -= amount
    refundMinor += amount
    byPaymentMethod.cash -= cashMinor
    byPaymentMethod.card -= cardMinor
    byPaymentMethod.transfer -= transferMinor
    const seller = sellerOf(refund.createdBy)
    sellers.set(refund.createdBy, { ...seller, revenueMinor: seller.revenueMinor - amount, refundMinor: seller.refundMinor + amount })
  }

  const expectedCashMinor = shift.openingCashMinor + cashBeforeCloseMinor
  return {
    state: shiftState(shift, today),
    receiptCount: own.length,
    revenueMinor,
    discountMinor,
    refundMinor,
    unpricedLines,
    byPaymentMethod,
    bySeller: [...sellers.values()].sort((a, b) => b.revenueMinor - a.revenueMinor),
    products: [...products.values()].sort((a, b) => b.quantity - a.quantity || b.revenueMinor - a.revenueMinor),
    expectedCashMinor,
    countedCashMinor: shift.closingCashMinor,
    differenceMinor: shift.closingCashMinor === null ? null : shift.closingCashMinor - expectedCashMinor,
    lateReceiptIds,
    lateRefundIds,
  }
}

// One receipt as the register's history lists it: its lines at the prices
// sold at, what they come to, the discount, what was due, and whether it was
// sold after the shift closed.
export interface ShiftReceipt<R extends Receipt> {
  receipt: R
  lines: { productId: Id, quantity: number, unitPriceMinor: number | null }[]
  subtotalMinor: number
  totalMinor: number
  late: boolean
}

// A shift's receipts, oldest first, for the register's history of the day.
// Receipts and lines of other shifts may be passed in; they are left out.
export const shiftReceipts = <R extends Receipt>(
  shift: Shift,
  receipts: readonly R[],
  lines: readonly ReceiptLine[],
  timeZone: string,
): ShiftReceipt<R>[] => {
  const linesOf = new Map<Id, ReceiptLine[]>()
  for (const line of lines) {
    if (line.sourceType !== 'receipt' || line.sourceId === null) continue
    linesOf.set(line.sourceId, [...linesOf.get(line.sourceId) ?? [], line])
  }
  return receipts
    .filter((receipt) => receipt.shiftId === shift.id)
    .sort((a, b) => micros(a.occurredAt) - micros(b.occurredAt))
    .map((receipt) => {
      const own = linesOf.get(receipt.id) ?? []
      return {
        receipt,
        lines: own.map((line) => ({ productId: line.productId, quantity: -line.quantityDelta, unitPriceMinor: line.unitPriceMinor })),
        subtotalMinor: receiptSubtotal(own),
        totalMinor: receiptDue(own, receipt.discountMinor),
        late: isLateSale(receipt.occurredAt, shift, timeZone),
      }
    })
}

// One refund as the register's history lists it: the goods brought back, the
// money given back, and whether it was after the shift closed.
export interface ShiftRefund<R extends Refund> {
  refund: R
  lines: { productId: Id, quantity: number, unitPriceMinor: number | null }[]
  totalMinor: number
  late: boolean
}

// A shift's refunds, oldest first, for the register's history of the day.
// Refunds and lines of other shifts may be passed in; they are left out.
export const shiftRefunds = <R extends Refund>(
  shift: Shift,
  refunds: readonly R[],
  lines: readonly ReceiptLine[],
  timeZone: string,
): ShiftRefund<R>[] => {
  const linesOf = new Map<Id, ReceiptLine[]>()
  for (const line of lines) {
    if (line.sourceType !== 'refund' || line.sourceId === null) continue
    linesOf.set(line.sourceId, [...linesOf.get(line.sourceId) ?? [], line])
  }
  return refunds
    .filter((refund) => refund.shiftId === shift.id)
    .sort((a, b) => micros(a.occurredAt) - micros(b.occurredAt))
    .map((refund) => ({
      refund,
      lines: (linesOf.get(refund.id) ?? []).map((line) => ({ productId: line.productId, quantity: line.quantityDelta, unitPriceMinor: line.unitPriceMinor })),
      totalMinor: paymentsTotal(refund.payments),
      late: isLateSale(refund.occurredAt, shift, timeZone),
    }))
}
