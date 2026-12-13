import type { DailyMovement, DayDiscount, DayRefund } from '@auto-crm/core'
import { can, paymentsTotal } from '@auto-crm/core'

import type { CategoryService, CategoryView } from './category.service'
import { categoryService } from './category.service'
import type { ProductService, ProductView } from './product.service'
import { productService } from './product.service'
import { ServiceError } from './service-error'
import type { ShopAccess } from './shop-access'
import { shopAccess } from './shop-access'

// What the reports screens compute from: live products with their stock and
// barcodes, deleted ones (the daily report still lists what they sold), the
// categories, and the whole ledger with the user's movements not synced yet,
// so reports match what the other screens show.
export interface ReportData {
  products: ProductView[]
  deletedProducts: ProductView[]
  categories: CategoryView[]
  movements: DailyMovement[]
  // The shop's default low-stock threshold, for the low-stock report.
  defaultMinStock: number | null
  // Receipts' discounts, the user's unsynced ones included, for the daily
  // report (none without shifts).
  discounts: DayDiscount[]
  // Refunds' amounts, likewise: what was given back for returned goods.
  refunds: DayRefund[]
}

// SPEC "Analytics": reports are computed on the device (pure functions in
// core), so this service only gathers their inputs. Admins only.
export class ReportService {
  constructor(
    private readonly shop: ShopAccess,
    private readonly products: Pick<ProductService, 'list' | 'listDeleted'>,
    private readonly categories: Pick<CategoryService, 'list'>,
  ) {}

  async load(): Promise<ReportData> {
    const context = this.shop.context()
    if (!can(context.role, 'viewReports')) throw new ServiceError('forbidden')
    const [products, deletedProducts, categories, ledger, operations] = await Promise.all([
      this.products.list(),
      this.products.listDeleted(),
      this.categories.list(),
      context.repositories.movements.list(),
      this.shop.unconfirmed(context),
    ])
    const [pending, settings, shiftRows] = await Promise.all([
      this.shop.pendingMovements(context, operations),
      this.shop.settings(context, operations),
      this.shop.shiftRows(context, operations),
    ])
    return {
      products,
      deletedProducts,
      categories,
      movements: [...ledger, ...pending],
      defaultMinStock: settings?.defaultMinStock ?? null,
      discounts: shiftRows.receipts
        .filter((receipt) => receipt.discountMinor > 0)
        .map(({ occurredAt, discountMinor }) => ({ occurredAt, discountMinor })),
      refunds: shiftRows.refunds.map(({ occurredAt, payments }) => ({ occurredAt, refundMinor: paymentsTotal(payments) })),
    }
  }
}

export const reportService = new ReportService(shopAccess, productService, categoryService)
