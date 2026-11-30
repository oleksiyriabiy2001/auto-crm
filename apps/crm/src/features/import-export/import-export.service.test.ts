import { afterEach, describe, expect, it, vi } from 'vitest'

import { guessMapping, planImport, readRows } from './import-plan'
import { ImportExportService } from './import-export.service'
import { CategoryService } from '@/shared/services/category.service'
import { ProductService } from '@/shared/services/product.service'
import { StockService } from '@/shared/services/stock.service'
import type { TestShop } from '@/shared/services/test-shop'
import { createTestShop, serverBarcode, serverCategory, serverMovement, serverProduct, testId } from '@/shared/services/test-shop'

// The real gateway reads Vite env vars and `window`, which tests don't have.
vi.mock('@/gateway', () => ({ gateway: {} }))

const FILTER = testId(1)
const OILS = testId(2)
const HEADERS = ['Назва', 'Артикул', 'Штрихкоди', 'Категорія', 'Одиниця', 'Ціна продажу', 'Залишок']

let shop: TestShop

afterEach(() => {
  shop.db.close()
})

const service = () => {
  const products = new ProductService(shop.access)
  return { products, importer: new ImportExportService(shop.access, products, new CategoryService(shop.access), new StockService(shop.access)) }
}

const seedShop = async (role: 'admin' | 'staff' = 'admin') => {
  shop = createTestShop(role)
  await shop.seed({
    categories: [serverCategory(OILS, { name: 'Оливи' })],
    products: [serverProduct(FILTER, { name: 'Фільтр', sku: 'FLT-1', salePriceMinor: 29_000 })],
    barcodes: [serverBarcode(testId(3), FILTER, '4011558000000')],
    movements: [serverMovement(testId(4), FILTER, 5)],
  })
}

const importRows = async (rows: string[][], chunkSize?: number) => {
  const { importer } = service()
  const plan = planImport(readRows(rows, guessMapping(HEADERS)), await importer.catalog())
  const progress: number[] = []
  const result = await importer.apply(plan, (done) => progress.push(done), chunkSize)
  return { plan, result, progress }
}

describe('ImportExportService', () => {
  it('imports new products with barcodes, a new category path and opening stock, and updates matched ones', async () => {
    await seedShop()
    const { result } = await importRows([
      ['Антифриз', 'AF-1', '4820000000024', 'Рідини / Охолодні', 'шт', '195', '12'],
      ['Олива 5W-30', '', '', 'Оливи', 'л', '', ''],
      ['', 'FLT-1', 'SHOP-9', '', '', '300', '99'],
    ])
    expect(result).toStrictEqual({ done: 3, error: null })

    const { products } = service()
    const list = await products.list()
    const antifreeze = list.find((product) => product.sku === 'AF-1')
    expect(antifreeze).toMatchObject({ name: 'Антифриз', quantity: 12, salePriceMinor: 19_500, barcodes: ['4820000000024'] })
    expect(list.find((product) => product.name === 'Олива 5W-30')).toMatchObject({ unit: 'l', categoryId: OILS, quantity: 0 })
    expect(list.find((product) => product.id === FILTER)).toMatchObject({ salePriceMinor: 30_000, quantity: 5, barcodes: ['4011558000000', 'SHOP-9'] })

    const categories = await new CategoryService(shop.access).list()
    expect(categories.find((category) => category.id === antifreeze?.categoryId)?.path).toStrictEqual(['Рідини', 'Охолодні'])
  })

  it('writes in chunks, reporting progress after each', async () => {
    await seedShop()
    const rows = Array.from({ length: 5 }, (_, i) => [`P${String(i)}`, `P-${String(i)}`, '', '', '', '', ''])
    const { progress, result } = await importRows(rows, 2)
    expect(progress).toStrictEqual([2, 4, 5])
    expect(result.done).toBe(5)
  })

  it('stops at a refused chunk, keeping the chunks before it', async () => {
    await seedShop()
    const { importer, products } = service()
    const plan = planImport(readRows([['A', 'A-1', '', '', '', '', ''], ['B', 'B-1', '', '', '', '', '']], guessMapping(HEADERS)), await importer.catalog())
    // Another change takes SKU B-1 after the preview was made.
    await products.create({ name: 'Хтось', sku: 'B-1', description: null, categoryId: null, unit: 'pcs', costPriceMinor: null, salePriceMinor: null, currency: 'UAH', minStock: null, locationNote: null, isActive: true, barcodes: [] })
    const result = await importer.apply(plan, () => undefined, 1)
    expect(result.done).toBe(1)
    expect(result.error).toMatchObject({ code: 'skuInUse' })
  })

  it('exports products with their stock as rows the import reads back as unchanged', async () => {
    await seedShop()
    const { importer } = service()
    const rows = await importer.exportRows()
    expect(rows[1]).toStrictEqual(['Фільтр', 'FLT-1', '4011558000000', '', 'шт', '150,00', '290,00', '', '', '', '5'])
    const plan = planImport(readRows(rows.slice(1), guessMapping(rows[0] ?? [])), await importer.catalog())
    expect(plan.rows.map((row) => row.kind)).toStrictEqual(['unchanged'])
  })

  it('is for roles that may import and export only', async () => {
    await seedShop('staff')
    await expect(service().importer.catalog()).rejects.toMatchObject({ code: 'forbidden' })
    await expect(service().importer.exportRows()).rejects.toMatchObject({ code: 'forbidden' })
  })
})
