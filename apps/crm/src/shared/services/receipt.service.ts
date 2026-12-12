import type { Id } from '@auto-crm/core'
import { IdSchema, PaymentMethodSchema, QuantitySchema, shiftState } from '@auto-crm/core'
import { z } from 'zod'

import { ServiceError } from './service-error'
import type { ShiftService } from './shift.service'
import { shiftService } from './shift.service'
import type { ShopAccess } from './shop-access'
import { shopAccess } from './shop-access'

// What the seller typed: how much of each product was sold.
const ReceiptInputSchema = z.object({
  shiftId: IdSchema,
  paymentMethod: PaymentMethodSchema,
  lines: z.array(z.object({ productId: IdSchema, quantity: QuantitySchema.positive() })).min(1),
})
export type ReceiptInput = z.input<typeof ReceiptInputSchema>

// A sale to one customer with shifts on: the receipt and its lines, all or
// nothing, each line with the product's current price and cost copied in.
export class ReceiptService {
  constructor(
    private readonly shop: ShopAccess,
    private readonly shifts: Pick<ShiftService, 'today'>,
  ) {}

  // A sale needs the shift open on this device. Late sales from other devices
  // still reach the server; this is only for what is sold here and now.
  async create(input: ReceiptInput): Promise<Id> {
    const { shiftId, paymentMethod, lines } = this.shop.parse(ReceiptInputSchema, input)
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
      return {
        type: 'receipt.create',
        payload: { id, shiftId, paymentMethod, discountMinor: 0, currency: 'UAH', occurredAt: this.shop.now().toISOString(), lines: priced },
      }
    })
    return id
  }
}

export const receiptService = new ReceiptService(shopAccess, shiftService)
