import type { Id, Payments } from '@auto-crm/core'
import { IdSchema, MoneyMinorSchema, PaymentMethodSchema, QuantitySchema, receiptDue, receiptSubtotal, shiftState } from '@auto-crm/core'
import { z } from 'zod'

import { ServiceError } from './service-error'
import type { ShiftService } from './shift.service'
import { shiftService } from './shift.service'
import type { ShopAccess } from './shop-access'
import { shopAccess } from './shop-access'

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
      const due = receiptDue(priced, discountMinor)
      // Part by card, the rest in cash; or all of it paid the one way chosen.
      let payments: Payments
      if (payment.method === 'split') {
        if (payment.cardMinor > due) throw new ServiceError('cardTooLarge')
        payments = { cashMinor: due - payment.cardMinor, cardMinor: payment.cardMinor, transferMinor: 0 }
      } else {
        payments = {
          cashMinor: payment.method === 'cash' ? due : 0,
          cardMinor: payment.method === 'card' ? due : 0,
          transferMinor: payment.method === 'transfer' ? due : 0,
        }
      }
      return {
        type: 'receipt.create',
        payload: { id, shiftId, payments, discountMinor, currency: 'UAH', occurredAt: this.shop.now().toISOString(), lines: priced },
      }
    })
    return id
  }
}

export const receiptService = new ReceiptService(shopAccess, shiftService)
