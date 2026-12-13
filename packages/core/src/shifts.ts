import { v5 } from 'uuid'

import type { AuditLogEntry, CashEntry, PaymentMethod, Payments, Receipt, Refund, Shift, StockMovement } from './entities'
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

// Fixed for good, like SHIFT_NAMESPACE.
const CANCEL_NAMESPACE = 'dde2c8f2-397d-4a1c-b695-723bc00e3cb8'

// The id of the `cancel` movement that brings back one sale line of a
// cancelled receipt. Every device derives the same one, so two admins who
// cancel a receipt offline write the same movements, and the server
// re-derives it to refuse any other. A UUIDv5 of the sale movement's id.
export const cancelMovementId = (saleMovementId: Id): Id => v5(saleMovementId, CANCEL_NAMESPACE)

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
export type ReceiptLine = Pick<StockMovement, 'id' | 'type' | 'productId' | 'quantityDelta' | 'unitPriceMinor' | 'sourceType' | 'sourceId'>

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
// receipt, and a refund is money given back, not a product unsold. A
// cancelled receipt counts nowhere.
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
  // Cash put into the drawer and taken out of it.
  cashInMinor: number
  cashOutMinor: number
  // The opening cash plus the cash parts of sales, less the cash refunds,
  // made before the close, plus cash put in and less cash taken out. A late
  // sale's or refund's money moved after the count, so it is left out here;
  // cash entries are about the drawer, so they always count.
  expectedCashMinor: number
  countedCashMinor: number | null
  // Counted minus expected: negative is a shortage. Null until counted.
  differenceMinor: number | null
  lateReceiptIds: Id[]
  lateRefundIds: Id[]
}

// One shift's report, from the shift's receipts and their lines, its refunds
// and its cash entries. Those of other shifts may be passed in; they are
// left out.
export const shiftReport = (
  shift: Shift,
  receipts: readonly Receipt[],
  lines: readonly ReceiptLine[],
  today: Day,
  timeZone: string,
  refunds: readonly Refund[] = [],
  cashEntries: readonly CashEntry[] = [],
): ShiftReport => {
  const own = receipts.filter((receipt) => receipt.shiftId === shift.id && receipt.cancelledAt === null)
  const ownIds = new Set(own.map((receipt) => receipt.id))
  const linesOf = new Map<Id, ReceiptLine[]>()
  for (const line of lines) {
    if (line.type !== 'sale' || line.sourceType !== 'receipt' || line.sourceId === null || !ownIds.has(line.sourceId)) continue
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

  let cashInMinor = 0
  let cashOutMinor = 0
  for (const entry of cashEntries) {
    if (entry.shiftId !== shift.id) continue
    if (entry.kind === 'in') cashInMinor += entry.amountMinor
    else cashOutMinor += entry.amountMinor
  }

  const expectedCashMinor = shift.openingCashMinor + cashBeforeCloseMinor + cashInMinor - cashOutMinor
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
    cashInMinor,
    cashOutMinor,
    expectedCashMinor,
    countedCashMinor: shift.closingCashMinor,
    differenceMinor: shift.closingCashMinor === null ? null : shift.closingCashMinor - expectedCashMinor,
    lateReceiptIds,
    lateRefundIds,
  }
}

// One receipt as the register's history lists it: its lines at the prices
// sold at, what they come to, the discount, what was due, and whether it was
// sold after the shift closed or cancelled. `lines` keeps each sale's
// movement id, which cancelling it needs.
export interface ShiftReceipt<R extends Receipt> {
  receipt: R
  lines: { movementId: Id, productId: Id, quantity: number, unitPriceMinor: number | null }[]
  subtotalMinor: number
  totalMinor: number
  late: boolean
  cancelled: boolean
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
    if (line.type !== 'sale' || line.sourceType !== 'receipt' || line.sourceId === null) continue
    linesOf.set(line.sourceId, [...linesOf.get(line.sourceId) ?? [], line])
  }
  return receipts
    .filter((receipt) => receipt.shiftId === shift.id)
    .sort((a, b) => micros(a.occurredAt) - micros(b.occurredAt))
    .map((receipt) => {
      const own = linesOf.get(receipt.id) ?? []
      return {
        receipt,
        lines: own.map((line) => ({ movementId: line.id, productId: line.productId, quantity: -line.quantityDelta, unitPriceMinor: line.unitPriceMinor })),
        subtotalMinor: receiptSubtotal(own),
        totalMinor: receiptDue(own, receipt.discountMinor),
        late: isLateSale(receipt.occurredAt, shift, timeZone),
        cancelled: receipt.cancelledAt !== null,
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

// A shift's cash entries, oldest first, for the register's history of the day.
// Entries of other shifts may be passed in; they are left out.
export const shiftCashEntries = <E extends CashEntry>(shift: Shift, entries: readonly E[]): E[] =>
  entries
    .filter((entry) => entry.shiftId === shift.id)
    .sort((a, b) => micros(a.occurredAt) - micros(b.occurredAt))

// A corrected figure: what it was before the first correction, and who made
// the latest one, when.
export interface Correction<T> {
  was: T
  by: string | null
  at: UtcTimestamp
}

export interface ShiftCorrections {
  // By shift id.
  openingCash: Map<Id, Correction<number>>
  countedCash: Map<Id, Correction<number>>
  // By receipt id.
  payments: Map<Id, Correction<Payments>>
  cancelled: Map<Id, { by: string | null, at: UtcTimestamp }>
}

// The corrections the audit log holds for shifts and receipts, so a report can
// mark what an admin changed. Other entries may be passed in; they are left
// out.
export const shiftCorrections = (entries: readonly AuditLogEntry[]): ShiftCorrections => {
  const corrections: ShiftCorrections = { openingCash: new Map(), countedCash: new Map(), payments: new Map(), cancelled: new Map() }
  const note = <T>(map: Map<Id, Correction<T>>, id: Id, was: T, entry: AuditLogEntry) =>
    map.set(id, { was: map.get(id)?.was ?? was, by: entry.actorName, at: entry.at })
  for (const entry of [...entries].sort((a, b) => micros(a.at) - micros(b.at))) {
    if (entry.entity === 'shift') {
      if (entry.changes.openingCashMinor) note(corrections.openingCash, entry.entityId, entry.changes.openingCashMinor.old, entry)
      if (entry.changes.closingCashMinor) note(corrections.countedCash, entry.entityId, entry.changes.closingCashMinor.old, entry)
    } else if (entry.entity === 'receipt') {
      if (entry.action === 'cancel') corrections.cancelled.set(entry.entityId, { by: entry.actorName, at: entry.at })
      else note(corrections.payments, entry.entityId, entry.changes.payments.old, entry)
    }
  }
  return corrections
}

// A slip handed to the customer (SHF-7): not fiscal. Its lines at the prices
// they went at, what they come to, and the money: what was paid for a
// receipt, what was given back for a refund.
export interface SlipLine {
  productId: Id
  quantity: number
  unitPriceMinor: number | null
  // Null for a line without a price.
  totalMinor: number | null
}

export interface Slip {
  kind: 'receipt' | 'refund'
  occurredAt: UtcTimestamp
  sellerId: Id
  lines: SlipLine[]
  // The priced lines, before the discount.
  subtotalMinor: number
  discountMinor: number
  // What the customer paid, or was given back.
  dueMinor: number
  payments: Payments
}

const slipLine = (productId: Id, quantity: number, unitPriceMinor: number | null): SlipLine => ({
  productId,
  quantity,
  unitPriceMinor,
  totalMinor: unitPriceMinor === null ? null : Math.round(quantity * unitPriceMinor),
})

// A receipt's slip, from its sales; other lines may be passed in.
export const receiptSlip = (receipt: Receipt, lines: readonly ReceiptLine[]): Slip => {
  const own = lines.filter((line) => line.type === 'sale' && line.sourceType === 'receipt' && line.sourceId === receipt.id)
  return {
    kind: 'receipt',
    occurredAt: receipt.occurredAt,
    sellerId: receipt.createdBy,
    lines: own.map((line) => slipLine(line.productId, -line.quantityDelta, line.unitPriceMinor)),
    subtotalMinor: receiptSubtotal(own),
    discountMinor: receipt.discountMinor,
    dueMinor: receiptDue(own, receipt.discountMinor),
    payments: receipt.payments,
  }
}

// A refund's slip, from the goods brought back; other lines may be passed in.
// The money given back is the refund's own amount, which the seller may have
// changed from the goods' prices.
export const refundSlip = (refund: Refund, lines: readonly ReceiptLine[]): Slip => {
  const own = lines
    .filter((line) => line.type === 'return' && line.sourceType === 'refund' && line.sourceId === refund.id)
    .map((line) => slipLine(line.productId, line.quantityDelta, line.unitPriceMinor))
  return {
    kind: 'refund',
    occurredAt: refund.occurredAt,
    sellerId: refund.createdBy,
    lines: own,
    subtotalMinor: own.reduce((sum, line) => sum + (line.totalMinor ?? 0), 0),
    discountMinor: 0,
    dueMinor: paymentsTotal(refund.payments),
    payments: refund.payments,
  }
}
