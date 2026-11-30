import type { ReportMovement } from '@auto-crm/core'
import { can } from '@auto-crm/core'

import type { CategoryService, CategoryView } from './category.service'
import { categoryService } from './category.service'
import type { ProductService, ProductView } from './product.service'
import { productService } from './product.service'
import { ServiceError } from './service-error'
import type { ShopAccess } from './shop-access'
import { shopAccess } from './shop-access'

// What the reports screen computes from: live products with their stock and
// barcodes, the categories, and the whole ledger with the user's movements
// not synced yet, so reports match what the other screens show.
export interface ReportData {
  products: ProductView[]
  categories: CategoryView[]
  movements: ReportMovement[]
}

// SPEC "Analytics": reports are computed on the device (pure functions in
// core), so this service only gathers their inputs. Admins only.
export class ReportService {
  constructor(
    private readonly shop: ShopAccess,
    private readonly products: Pick<ProductService, 'list'>,
    private readonly categories: Pick<CategoryService, 'list'>,
  ) {}

  async load(): Promise<ReportData> {
    const context = this.shop.context()
    if (!can(context.role, 'viewReports')) throw new ServiceError('forbidden')
    const [products, categories, ledger, operations] = await Promise.all([
      this.products.list(),
      this.categories.list(),
      context.repositories.movements.list(),
      this.shop.unconfirmed(context),
    ])
    const pending = await this.shop.pendingMovements(context, operations)
    return { products, categories, movements: [...ledger, ...pending] }
  }
}

export const reportService = new ReportService(shopAccess, productService, categoryService)
