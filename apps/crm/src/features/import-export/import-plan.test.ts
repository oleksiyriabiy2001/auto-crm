import { describe, expect, it } from 'vitest'

import type { ImportCatalog } from './import-plan'
import { guessMapping, planImport, readRows } from './import-plan'

const id = (n: number) => `0190a5d0-0000-7000-8000-${String(n).padStart(12, '0')}`
const OILS = id(100)
const MOTOR = id(101)

const existing = {
  id: id(1),
  sku: 'OIL-5W30',
  name: 'Олива 5W-30',
  description: null,
  categoryId: OILS,
  unit: 'l' as const,
  costPriceMinor: 26_000,
  salePriceMinor: 36_000,
  minStock: 10,
  locationNote: 'Бочка',
  deletedAt: null,
}

const catalog: ImportCatalog = {
  products: [
    existing,
    { ...existing, id: id(2), sku: 'FLT-1', name: 'Фільтр', categoryId: null, unit: 'pcs', minStock: null, locationNote: null },
    { ...existing, id: id(3), sku: 'OLD-1', name: 'Старий', deletedAt: '2026-11-01T00:00:00.000Z' },
  ],
  barcodes: [{ productId: id(2), barcode: '4011558000000' }],
  categories: [{ id: OILS, path: ['Оливи'] }, { id: MOTOR, path: ['Оливи', 'Моторні'] }],
}

const HEADERS = ['Назва', 'Артикул', 'Штрихкоди', 'Категорія', 'Одиниця', 'Собівартість', 'Ціна продажу, грн', 'Мінімальний залишок', 'Де лежить', 'Опис', 'Залишок']

const plan = (rows: string[][]) => planImport(readRows(rows, guessMapping(HEADERS)), catalog)
const row = (cells: Partial<Record<'name' | 'sku' | 'barcodes' | 'category' | 'unit' | 'cost' | 'price' | 'min' | 'location' | 'description' | 'quantity', string>>) =>
  [cells.name ?? '', cells.sku ?? '', cells.barcodes ?? '', cells.category ?? '', cells.unit ?? '', cells.cost ?? '', cells.price ?? '', cells.min ?? '', cells.location ?? '', cells.description ?? '', cells.quantity ?? '']

describe('guessMapping', () => {
  it('recognises Ukrainian and English headers, ignoring case, spaces and a currency note', () => {
    expect(guessMapping(HEADERS)).toStrictEqual({
      name: 0, sku: 1, barcodes: 2, category: 3, unit: 4, costPrice: 5, salePrice: 6, minStock: 7, locationNote: 8, description: 9, quantity: 10,
    })
    expect(guessMapping([' NAME ', 'Price', 'qty', 'Колір'])).toMatchObject({ name: 0, salePrice: 1, quantity: 2, sku: null })
  })
})

describe('planImport', () => {
  it('creates a new product, with its barcodes, opening stock and an existing category', () => {
    const [result] = plan([row({ name: 'Антифриз', sku: 'AF-1', barcodes: '4820000000024, SHOP-1', category: 'Оливи / Моторні', unit: 'шт', price: '195,00', quantity: '12' })]).rows
    expect(result).toStrictEqual({
      line: 2,
      kind: 'create',
      fields: {
        name: 'Антифриз', sku: 'AF-1', description: null, category: { id: MOTOR }, unit: 'pcs',
        costPriceMinor: null, salePriceMinor: 19_500, minStock: null, locationNote: null,
      },
      barcodes: ['4820000000024', 'SHOP-1'],
      quantity: 12,
    })
  })

  it('creates a category it does not know, parents first, once', () => {
    const result = plan([
      row({ name: 'Колодки', category: 'Гальма / Колодки' }),
      row({ name: 'Диски', category: 'Гальма/Колодки' }),
    ])
    expect(result.newCategories).toStrictEqual([['Гальма'], ['Гальма', 'Колодки']])
    expect(result.rows[0]).toMatchObject({ kind: 'create', fields: { category: { create: 'гальма / колодки' } } })
  })

  it('updates a product found by SKU with the fields that differ; blank cells change nothing', () => {
    const [result] = plan([row({ name: 'Олива 5W-30', sku: 'OIL-5W30', price: '380', location: '' })]).rows
    expect(result).toStrictEqual({ line: 2, kind: 'update', productId: id(1), changes: { salePriceMinor: 38_000 }, newBarcodes: [], quantityIgnored: false })
  })

  it('finds a product by barcode and adds the barcodes it does not have yet', () => {
    const [result] = plan([row({ barcodes: '4011558000000 SHOP-7', name: 'Фільтр' })]).rows
    expect(result).toMatchObject({ kind: 'update', productId: id(2), changes: {}, newBarcodes: ['SHOP-7'] })
  })

  it('says a matched product is unchanged, and that its quantity was not applied', () => {
    const [result] = plan([row({ sku: 'OIL-5W30', name: 'Олива 5W-30', quantity: '99' })]).rows
    expect(result).toStrictEqual({ line: 2, kind: 'unchanged', productId: id(1), quantityIgnored: true })
  })

  it('refuses rows it cannot import, naming every problem', () => {
    const result = plan([
      row({ sku: 'NEW-1' }), // no name for a new product
      row({ name: 'X', price: 'дорого', unit: 'ящик', quantity: '-1' }),
      row({ name: 'Y', sku: 'OLD-1' }), // belongs to a deleted product
      row({ name: 'Z', barcodes: '4011558000000', sku: 'Z-1' }), // barcode of another product
      row({ name: 'A', sku: 'DUP' }),
      row({ name: 'B', sku: 'DUP' }), // same SKU twice in the file
    ]).rows
    expect(result.map((r) => (r.kind === 'error' ? r.problems : r.kind))).toStrictEqual([
      ['nameMissing'],
      ['badUnit', 'badPrice', 'badQuantity'],
      ['skuOfDeleted'],
      ['barcodeTaken'],
      'create',
      ['duplicateSku'],
    ])
  })
})
