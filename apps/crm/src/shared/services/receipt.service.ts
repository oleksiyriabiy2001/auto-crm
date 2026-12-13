import type { Id, Overlaid, Payments, Receipt, StockMovement } from '@auto-crm/core'
import { can, cancelMovementId, IdSchema, MoneyMinorSchema, PaymentMethodSchema, QuantitySchema, receiptDue, receiptSubtotal, shiftState } from '@auto-crm/core'
import { z } from 'zod'

import { ServiceError } from './service-error'
import type { ShiftService } from './shift.service'
import { shiftService } from './shift.service'
import type { ShopAccess } from './shop-access'
import { shopAccess } from './shop-access'
import type { ShopContext } from '@/sync/sync.service'

// How the customer paid: one way, or part by card and the rest in cash.
const PaymentInputSchema = z.discriminatedUnion('method', [
  z.object({ method: PaymentMethodSchema }),
  z.object({ method: z.literal('split'), cardMinor: MoneyMinorSchema }),
])
export type PaymentInput = z.input<typeof PaymentInputSchema>

// What the seller typed: how much of each product was sold, any discount off
// the whole receipt, and how it was paid.
const ReceiptInputSchema = z.object({
  shiftId: IdSchema,
  payment: PaymentInputSchema,
  discountMinor: MoneyMinorSchema.default(0),
  lines: z.array(z.object({ productId: IdSchema, quantity: QuantitySchema.positive() })).min(1),
})
export type ReceiptInput = z.input<typeof ReceiptInputSchema>

// Part by card, the rest in cash; or all of what is due paid the one way
// chosen.
const paymentsFor = (payment: z.output<typeof PaymentInputSchema>, due: number): Payments => {
  if (payment.method === 'split') {
    if (payment.cardMinor > due) throw new ServiceError('cardTooLarge')
    return { cashMinor: due - payment.cardMinor, cardMinor: payment.cardMinor, transferMinor: 0 }
  }
  return {
    cashMinor: payment.method === 'cash' ? due : 0,
    cardMinor: payment.method === 'card' ? due : 0,
    transferMinor: payment.method === 'transfer' ? due : 0,
  }
}

const samePayments = (a: Payments, b: Payments): boolean =>
  a.cashMinor === b.cashMinor && a.cardMinor === b.cardMinor && a.transferMinor === b.transferMinor

// A sale to one customer with shifts on: the receipt and its lines, all or
// nothing, each line with the product's current price and cost copied in. A
// discount is at most what the priced lines come to.
export class ReceiptService {
  constructor(
    private readonly shop: ShopAccess,
    private readonly shifts: Pick<ShiftService, 'today'>,
  ) {}

  // A sale needs the shift open on this device. Late sales from other devices
  // still reach the server; this is only for what is sold here and now.
  async create(input: ReceiptInput): Promise<Id> {
    const { shiftId, payment, discountMinor, lines } = this.shop.parse(ReceiptInputSchema, input)
    const context = this.shop.context()
    const { shifts } = await this.shop.shiftRows(context, await this.shop.unconfirmed(context))
    const shift = shifts.find((row) => row.id === shiftId)
    if (!shift || shiftState(shift, this.shifts.today()) !== 'open') throw new ServiceError('shiftNotOpen')

    const id = this.shop.newId()
    const withIds = lines.map((line) => ({ ...line, id: this.shop.newId() }))
    await this.shop.submit((_context, catalog) => {
      const priced = withIds.map((line) => {
        // A sale of a deleted product still happened, so deleted products count.
        const product = catalog.products.find((row) => row.id === line.productId)
        if (!product) throw new ServiceError('notFound')
        return {
          id: line.id,
          productId: line.productId,
          quantityDelta: -line.quantity,
          unitPriceMinor: product.salePriceMinor,
          unitCostMinor: product.costPriceMinor,
        }
      })
      if (discountMinor > receiptSubtotal(priced)) throw new ServiceError('discountTooLarge')
      const payments = paymentsFor(payment, receiptDue(priced, discountMinor))
      return {
        type: 'receipt.create',
        payload: { id, shiftId, payments, discountMinor, currency: 'UAH', occurredAt: this.shop.now().toISOString(), lines: priced },
      }
    })
    return id
  }

  // An admin corrects how a standing receipt was paid (SHF-6). Its total
  // stays what was due.
  async correctPayments(id: Id, payment: PaymentInput): Promise<void> {
    const input = this.shop.parse(z.object({ id: IdSchema, payment: PaymentInputSchema }), { id, payment })
    const { receipt, sales } = await this.standing(this.shop.context(), input.id)
    const payments = paymentsFor(input.payment, receiptDue(sales, receipt.discountMinor))
    if (samePayments(payments, receipt.payments)) return
    await this.shop.submit(() => ({ type: 'receipt.correctPayments', payload: { id: input.id, payments } }))
  }

  // An admin cancels a receipt recorded by mistake (SHF-6): each of its sales
  // comes back as a `cancel` at the receipt's time. No money changes hands.
  async cancel(id: Id): Promise<void> {
    const receiptId = this.shop.parse(IdSchema, id)
    const { receipt, sales } = await this.standing(this.shop.context(), receiptId)
    await this.shop.submit(() => ({
      type: 'receipt.cancel',
      payload: {
        id: receiptId,
        cancelledAt: this.shop.now().toISOString(),
        occurredAt: receipt.occurredAt,
        currency: receipt.currency,
        lines: sales.map((sale) => ({
          id: cancelMovementId(sale.id),
          saleMovementId: sale.id,
          productId: sale.productId,
          quantityDelta: -sale.quantityDelta,
          unitPriceMinor: sale.unitPriceMinor,
          unitCostMinor: sale.unitCostMinor,
        })),
      },
    }))
  }

  // A receipt an admin may still correct, with its sales, the user's unsynced
  // ones included.
  private async standing(context: ShopContext, id: Id): Promise<{ receipt: Overlaid<Receipt>, sales: StockMovement[] }> {
    if (!can(context.role, 'correctShifts')) throw new ServiceError('forbidden')
    const operations = await this.shop.unconfirmed(context)
    const [{ receipts }, ledger, pending] = await Promise.all([
      this.shop.shiftRows(context, operations),
      context.repositories.movements.list(),
      this.shop.pendingMovements(context, operations),
    ])
    const receipt = receipts.find((row) => row.id === id)
    if (receipt?.cancelledAt !== null) throw new ServiceError('notFound')
    const sales = [...ledger, ...pending].filter((row) => row.type === 'sale' && row.sourceType === 'receipt' && row.sourceId === id)
    return { receipt, sales }
  }
}

export const receiptService = new ReceiptService(shopAccess, shiftService)
