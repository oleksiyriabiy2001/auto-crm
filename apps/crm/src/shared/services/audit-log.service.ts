import type { AuditLogEntry, Currency, Day, Id, ProductUnit, UtcTimestamp } from '@auto-crm/core'
import { can } from '@auto-crm/core'

import { ServiceError } from './service-error'
import type { ShopAccess } from './shop-access'
import { shopAccess } from './shop-access'

// An audit entry with what it is about, for the audit log screen: a product
// (null fields when it is not on the device), or a corrected shift or
// receipt (SHF-6) with its register and when it was; null when not on the
// device.
export interface AuditLogItem {
  entry: AuditLogEntry
  productId: Id | null
  productName: string | null
  unit: ProductUnit | null
  currency: Currency
  shift: { registerName: string, day: Day } | null
  receipt: { registerName: string, occurredAt: UtcTimestamp } | null
}

// AUD-1: the server's audit log, as last pulled. Read-only: only the server
// writes it and only the sync engine stores it.
export class AuditLogService {
  constructor(private readonly shop: ShopAccess) {}

  // Newest first. Admins only, like the server.
  async list(): Promise<AuditLogItem[]> {
    const context = this.shop.context()
    if (!can(context.role, 'viewReports')) throw new ServiceError('forbidden')
    const { auditLog, products, cashRegisters, shifts, receipts } = context.repositories
    const [entries, productRows, registerRows, shiftRows, receiptRows] = await Promise.all([
      auditLog.list(),
      products.list(),
      cashRegisters.list(),
      shifts.list(),
      receipts.list(),
    ])
    const byId = new Map(productRows.map((product) => [product.id, product]))
    const registerNames = new Map(registerRows.map((register) => [register.id, register.name]))
    const shiftById = new Map(shiftRows.map((shift) => [shift.id, shift]))
    const receiptById = new Map(receiptRows.map((receipt) => [receipt.id, receipt]))
    const shiftOf = (id: Id) => {
      const shift = shiftById.get(id)
      return shift ? { registerName: registerNames.get(shift.registerId) ?? '', day: shift.day } : null
    }

    return entries.map((entry) => {
      const productId = entry.entity === 'stock_movement'
        ? entry.changes.productId
        : entry.entity === 'product' ? entry.entityId : null
      const product = productId === null ? undefined : byId.get(productId)
      const receipt = entry.entity === 'receipt' ? receiptById.get(entry.entityId) : undefined
      return {
        entry,
        productId,
        productName: product?.name ?? null,
        unit: product?.unit ?? null,
        currency: product?.currency ?? 'UAH',
        shift: entry.entity === 'shift' ? shiftOf(entry.entityId) : null,
        receipt: receipt ? { registerName: shiftOf(receipt.shiftId)?.registerName ?? '', occurredAt: receipt.occurredAt } : null,
      }
    })
  }
}

export const auditLogService = new AuditLogService(shopAccess)
