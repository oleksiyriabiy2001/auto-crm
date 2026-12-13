import type { Id, ProductUnit, ShopSettings, Slip, SlipLine } from '@auto-crm/core'
import { IdSchema, receiptSlip, refundSlip } from '@auto-crm/core'

import { ServiceError } from './service-error'
import type { ShopAccess } from './shop-access'
import { shopAccess } from './shop-access'

// A slip as printed: the shop's details from its settings (null before the
// first pull; the screen then shows the shop's own name), the register, and
// each line's product name and unit.
export interface SlipView extends Omit<Slip, 'lines'> {
  shop: Pick<ShopSettings, 'displayName' | 'legalName' | 'address' | 'phone' | 'taxId'> | null
  registerName: string
  lines: (SlipLine & { name: string | null, unit: ProductUnit | null })[]
}

// The slips handed to customers (SHF-7): built on the device from its local
// data, so a sale not synced yet, or made offline, prints at once.
export class SlipService {
  constructor(private readonly shop: ShopAccess) {}

  async receipt(id: Id): Promise<SlipView> {
    return this.load(this.shop.parse(IdSchema, id), 'receipt')
  }

  async refund(id: Id): Promise<SlipView> {
    return this.load(this.shop.parse(IdSchema, id), 'refund')
  }

  private async load(id: Id, kind: Slip['kind']): Promise<SlipView> {
    const context = this.shop.context()
    const operations = await this.shop.unconfirmed(context)
    const [rows, catalog, settings, ledger, pending] = await Promise.all([
      this.shop.shiftRows(context, operations),
      this.shop.catalog(context, operations),
      this.shop.settings(context, operations),
      context.repositories.movements.list(),
      this.shop.pendingMovements(context, operations),
    ])
    const lines = [...ledger, ...pending]
    let slip: Slip
    let shiftId: Id
    if (kind === 'receipt') {
      const receipt = rows.receipts.find((row) => row.id === id)
      if (!receipt) throw new ServiceError('notFound')
      slip = receiptSlip(receipt, lines)
      shiftId = receipt.shiftId
    } else {
      const refund = rows.refunds.find((row) => row.id === id)
      if (!refund) throw new ServiceError('notFound')
      slip = refundSlip(refund, lines)
      shiftId = refund.shiftId
    }
    const registerId = rows.shifts.find((row) => row.id === shiftId)?.registerId
    const products = new Map(catalog.products.map((product) => [product.id, product]))
    return {
      ...slip,
      shop: settings
        ? { displayName: settings.displayName, legalName: settings.legalName, address: settings.address, phone: settings.phone, taxId: settings.taxId }
        : null,
      registerName: rows.registers.find((row) => row.id === registerId)?.name ?? '',
      lines: slip.lines.map((line) => {
        const product = products.get(line.productId)
        return { ...line, name: product?.name ?? null, unit: product?.unit ?? null }
      }),
    }
  }
}

export const slipService = new SlipService(shopAccess)
