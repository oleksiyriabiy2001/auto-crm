import type { AuditLogEntry, Currency, Id, ProductUnit } from '@auto-crm/core'
import { can } from '@auto-crm/core'

import { ServiceError } from './service-error'
import type { ShopAccess } from './shop-access'
import { shopAccess } from './shop-access'

// An audit entry with the product it is about, for the audit log screen.
// The product fields are null when the product is not on the device.
export interface AuditLogItem {
  entry: AuditLogEntry
  productId: Id
  productName: string | null
  unit: ProductUnit | null
  currency: Currency
}

// AUD-1: the server's audit log, as last pulled. Read-only: only the server
// writes it and only the sync engine stores it.
export class AuditLogService {
  constructor(private readonly shop: ShopAccess) {}

  // Newest first. Admins only, like the server.
  async list(): Promise<AuditLogItem[]> {
    const context = this.shop.context()
    if (!can(context.role, 'viewReports')) throw new ServiceError('forbidden')
    const { auditLog, products } = context.repositories
    const [entries, productRows] = await Promise.all([auditLog.list(), products.list()])
    const byId = new Map(productRows.map((product) => [product.id, product]))

    return entries.map((entry) => {
      const productId = entry.action === 'adjustment' ? entry.changes.productId : entry.entityId
      const product = byId.get(productId)
      return {
        entry,
        productId,
        productName: product?.name ?? null,
        unit: product?.unit ?? null,
        currency: product?.currency ?? 'UAH',
      }
    })
  }
}

export const auditLogService = new AuditLogService(shopAccess)
