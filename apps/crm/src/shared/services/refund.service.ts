import type { Id, Payments } from '@auto-crm/core'
import { IdSchema, MoneyMinorSchema, PaymentMethodSchema, QuantitySchema, receiptSubtotal, shiftState } from '@auto-crm/core'
import { z } from 'zod'

import { ServiceError } from './service-error'
import type { ShiftService } from './shift.service'
import { shiftService } from './shift.service'
import type { ShopAccess } from './shop-access'
import { shopAccess } from './shop-access'

// What the seller typed: how much of each product came back, how the money
// was given back, and how much, when it isn't the goods at their prices.
const RefundInputSchema = z.object({
  shiftId: IdSchema,
  method: PaymentMethodSchema,
  amountMinor: MoneyMinorSchema.optional(),
  lines: z.array(z.object({ productId: IdSchema, quantity: QuantitySchema.positive() })).min(1),
})
export type RefundInput = z.input<typeof RefundInputSchema>

// Returned goods with shifts on: the refund and its lines, all or nothing.
// The goods go back to stock at the products' current prices and costs; the
// money given back is those prices unless the seller agreed another amount.
export class RefundService {
  constructor(
    private readonly shop: ShopAccess,
    private readonly shifts: Pick<ShiftService, 'today'>,
  ) {}

  // A refund needs the shift open on this device, like a sale.
  async create(input: RefundInput): Promise<Id> {
    const { shiftId, method, amountMinor, lines } = this.shop.parse(RefundInputSchema, input)
    const context = this.shop.context()
    const { shifts } = await this.shop.shiftRows(context, await this.shop.unconfirmed(context))
    const shift = shifts.find((row) => row.id === shiftId)
    if (!shift || shiftState(shift, this.shifts.today()) !== 'open') throw new ServiceError('shiftNotOpen')

    const id = this.shop.newId()
    const withIds = lines.map((line) => ({ ...line, id: this.shop.newId() }))
    await this.shop.submit((_context, catalog) => {
      const priced = withIds.map((line) => {
        // A deleted product can still be brought back.
        const product = catalog.products.find((row) => row.id === line.productId)
        if (!product) throw new ServiceError('notFound')
        return {
          id: line.id,
          productId: line.productId,
          quantityDelta: line.quantity,
          unitPriceMinor: product.salePriceMinor,
          unitCostMinor: product.costPriceMinor,
        }
      })
      // The goods at their prices: what a sale of them would come to.
      const atPrices = receiptSubtotal(priced.map((line) => ({ quantityDelta: -line.quantityDelta, unitPriceMinor: line.unitPriceMinor })))
      const amount = amountMinor ?? atPrices
      const payments: Payments = {
        cashMinor: method === 'cash' ? amount : 0,
        cardMinor: method === 'card' ? amount : 0,
        transferMinor: method === 'transfer' ? amount : 0,
      }
      return {
        type: 'refund.create',
        payload: { id, shiftId, payments, currency: 'UAH', occurredAt: this.shop.now().toISOString(), lines: priced },
      }
    })
    return id
  }
}

export const refundService = new RefundService(shopAccess, shiftService)
