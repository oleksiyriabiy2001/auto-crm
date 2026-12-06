import type { Id } from '@auto-crm/core'
import { can, symbologyOf } from '@auto-crm/core'

import type { CategoryRef, ImportCatalog, ImportPlan, PlannedRow } from './import-plan'
import { pathKey } from './import-plan'
import { unitLabel } from '@/shared/utils/labels'
import { toMoneyText, toQuantityText } from '@/shared/utils/number-text'
import type { CategoryService } from '@/shared/services/category.service'
import { categoryService } from '@/shared/services/category.service'
import type { ProductChanges, ProductService } from '@/shared/services/product.service'
import { productService } from '@/shared/services/product.service'
import { ServiceError } from '@/shared/services/service-error'
import type { OperationBuild, ShopAccess } from '@/shared/services/shop-access'
import { shopAccess } from '@/shared/services/shop-access'
import type { StockService } from '@/shared/services/stock.service'
import { stockService } from '@/shared/services/stock.service'

// INV-7 and INV-8 (admins): the shop's products to and from CSV. Import goes
// through the same checks as editing a product by hand, in chunks, each
// written all or nothing.
const CHUNK_SIZE = 200

export const EXPORT_HEADERS = [
  'Назва', 'Артикул', 'Штрихкоди', 'Категорія', 'Одиниця', 'Собівартість', 'Ціна продажу', 'Мінімальний залишок', 'Де лежить', 'Опис', 'Залишок',
]
// Free-text columns, guarded against spreadsheet formulas on export.
export const EXPORT_TEXT_COLUMNS = [0, 1, 2, 3, 8, 9]

export interface ImportResult {
  done: number // rows written
  error: unknown // why the next chunk was refused, or null
}

export class ImportExportService {
  constructor(
    private readonly shop: ShopAccess,
    private readonly products: Pick<ProductService, 'list' | 'buildCreate' | 'buildUpdate' | 'buildAddBarcode'>,
    private readonly categories: Pick<CategoryService, 'list' | 'buildCreate'>,
    private readonly stock: Pick<StockService, 'buildMovement'>,
  ) {}

  // What a planned import is matched against, unsynced changes included.
  async catalog(): Promise<ImportCatalog> {
    const context = this.allowed()
    const [catalog, categories] = await Promise.all([this.shop.catalog(context, await this.shop.unconfirmed(context)), this.categories.list()])
    return {
      products: catalog.products,
      barcodes: catalog.barcodes.filter((barcode) => barcode.deletedAt === null),
      categories,
    }
  }

  // Live products with their current stock, header first, as text the import
  // reads back (decimal commas, unit labels, category paths).
  async exportRows(): Promise<string[][]> {
    this.allowed()
    const [products, categories] = await Promise.all([this.products.list(), this.categories.list()])
    const paths = new Map(categories.map((category) => [category.id, category.path.join(' / ')]))
    return [EXPORT_HEADERS, ...products.map((product) => [
      product.name,
      product.sku ?? '',
      product.barcodes.join(', '),
      product.categoryId === null ? '' : paths.get(product.categoryId) ?? '',
      unitLabel(product.unit),
      toMoneyText(product.costPriceMinor),
      toMoneyText(product.salePriceMinor),
      toQuantityText(product.minStock),
      product.locationNote ?? '',
      product.description ?? '',
      toQuantityText(product.quantity),
    ])]
  }

  // Writes a plan: new categories first, then the rows in chunks. A refused
  // chunk saves nothing and stops the import; the chunks before it stay, and
  // importing the same file again picks up where it stopped.
  async apply(plan: ImportPlan, onProgress: (done: number) => void, chunkSize = CHUNK_SIZE): Promise<ImportResult> {
    this.allowed()
    const rows = plan.rows.filter((row) => row.kind === 'create' || row.kind === 'update')
    let done = 0
    try {
      const categoryIds = await this.createCategories(plan.newCategories)
      for (let start = 0; start < rows.length; start += chunkSize) {
        const chunk = rows.slice(start, start + chunkSize)
        await this.shop.submitMany(chunk.flatMap((row) => this.rowBuilds(row, categoryIds)))
        done += chunk.length
        onProgress(done)
      }
      return { done, error: null }
    } catch (error) {
      return { done, error }
    }
  }

  private allowed() {
    const context = this.shop.context()
    if (!can(context.role, 'importExport')) throw new ServiceError('forbidden')
    return context
  }

  // Creates the plan's new categories, parents first; returns every category
  // id by path key, existing ones included.
  private async createCategories(paths: readonly string[][]): Promise<Map<string, Id>> {
    const ids = new Map((await this.categories.list()).map((category) => [pathKey(category.path), category.id]))
    const builds: OperationBuild[] = []
    for (const path of paths) {
      const parentId = path.length > 1 ? ids.get(pathKey(path.slice(0, -1))) ?? null : null
      const { id, build } = this.categories.buildCreate({ name: path.at(-1) ?? '', parentId })
      ids.set(pathKey(path), id)
      builds.push(build)
    }
    if (builds.length > 0) await this.shop.submitMany(builds)
    return ids
  }

  private rowBuilds(row: PlannedRow, categoryIds: ReadonlyMap<string, Id>): OperationBuild[] {
    const categoryId = (ref: CategoryRef | null): Id | null => (ref === null ? null : 'id' in ref ? ref.id : categoryIds.get(ref.create) ?? null)
    if (row.kind === 'create') {
      const { category, ...fields } = row.fields
      const { id, build } = this.products.buildCreate({
        ...fields,
        categoryId: categoryId(category),
        currency: 'UAH',
        isActive: true,
        barcodes: row.barcodes.map((barcode) => ({ barcode, symbology: symbologyOf(barcode) })),
      })
      const opening = row.quantity !== null && row.quantity > 0
        ? [this.stock.buildMovement({ productId: id, type: 'initial', quantity: row.quantity, note: null }).build]
        : []
      return [build, ...opening]
    }
    if (row.kind !== 'update') return []
    const { category, ...changes } = row.changes
    const update: ProductChanges = { ...changes, ...(category ? { categoryId: categoryId(category) } : {}) }
    return [
      ...(Object.keys(update).length > 0 ? [this.products.buildUpdate(row.productId, update)] : []),
      ...row.newBarcodes.map((barcode) => this.products.buildAddBarcode(row.productId, { barcode, symbology: symbologyOf(barcode) }).build),
    ]
  }
}

export const importExportService = new ImportExportService(shopAccess, productService, categoryService, stockService)
