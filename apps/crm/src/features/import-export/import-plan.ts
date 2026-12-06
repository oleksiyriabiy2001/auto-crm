import type { Id, ProductUnit } from '@auto-crm/core'
import { BarcodeTextSchema } from '@auto-crm/core'

import { MoneyTextSchema, QuantityTextSchema } from '@/shared/utils/number-text'

// INV-7: what importing a spreadsheet will do, row by row, before anything is
// saved. Rows are matched to products by SKU, or by barcode when the row has
// no SKU. A blank cell changes nothing, so a partial spreadsheet cannot wipe
// data. Rows with problems are skipped, never half-imported.

export const IMPORT_FIELDS = [
  'name', 'sku', 'barcodes', 'category', 'unit', 'costPrice', 'salePrice', 'minStock', 'locationNote', 'description', 'quantity',
] as const
export type ImportField = typeof IMPORT_FIELDS[number]
// The column each field is read from; null when it is not imported.
export type ColumnMapping = Record<ImportField, number | null>

export type ImportProblem
  = | 'nameMissing' | 'badBarcode' | 'badUnit' | 'badCost' | 'badPrice' | 'badMinStock' | 'badQuantity'
    | 'skuOfDeleted' | 'skuTaken' | 'barcodeTaken' | 'duplicateSku' | 'duplicateBarcode'

// What the planner needs of the shop's data: products (deleted ones too, as
// their SKUs stay taken), live barcodes and live categories with their paths.
interface CatalogProduct {
  id: Id
  sku: string | null
  name: string
  description: string | null
  categoryId: Id | null
  unit: ProductUnit
  costPriceMinor: number | null
  salePriceMinor: number | null
  minStock: number | null
  locationNote: string | null
  deletedAt: string | null
}

export interface ImportCatalog {
  products: readonly CatalogProduct[]
  barcodes: readonly { productId: Id, barcode: string }[]
  categories: readonly { id: Id, path: readonly string[] }[]
}

// A category by id, or one the import creates, by its normalised path.
export type CategoryRef = { id: Id } | { create: string }

export interface ImportFields {
  name: string | null
  sku: string | null
  description: string | null
  category: CategoryRef | null
  unit: ProductUnit | null
  costPriceMinor: number | null
  salePriceMinor: number | null
  minStock: number | null
  locationNote: string | null
}

// The fields an import changes on a matched product. A blank cell is no
// change, so no field is ever set to empty.
export type ProductUpdate = Partial<{
  name: string
  sku: string
  description: string
  category: CategoryRef
  unit: ProductUnit
  costPriceMinor: number
  salePriceMinor: number
  minStock: number
  locationNote: string
}>

export type PlannedRow
  = | { line: number, kind: 'create', fields: ImportFields & { name: string, unit: ProductUnit }, barcodes: string[], quantity: number | null }
    | { line: number, kind: 'update', productId: Id, changes: ProductUpdate, newBarcodes: string[], quantityIgnored: boolean }
    | { line: number, kind: 'unchanged', productId: Id, quantityIgnored: boolean }
    | { line: number, kind: 'error', problems: ImportProblem[] }

export interface ImportPlan {
  rows: PlannedRow[]
  // Paths to create, parents first.
  newCategories: string[][]
}

// Header names people use, normalised (see normalise).
const SYNONYMS: Record<ImportField, readonly string[]> = {
  name: ['назва', 'найменування', 'товар', 'name', 'product'],
  sku: ['артикул', 'код', 'код товару', 'sku', 'article'],
  barcodes: ['штрихкод', 'штрихкоди', 'штрих-код', 'barcode', 'barcodes', 'ean'],
  category: ['категорія', 'група', 'category', 'group'],
  unit: ['одиниця', 'од', 'од.', 'одиниця виміру', 'unit'],
  costPrice: ['собівартість', 'закупівельна ціна', 'ціна закупівлі', 'cost', 'cost price'],
  salePrice: ['ціна продажу', 'ціна', 'роздрібна ціна', 'price', 'sale price'],
  minStock: ['мінімальний залишок', 'мін. залишок', 'мінімум', 'min stock'],
  locationNote: ['де лежить', 'місце', 'розташування', 'комірка', 'location'],
  description: ['опис', 'примітка', 'description', 'note'],
  quantity: ['залишок', 'кількість', 'к-сть', 'qty', 'quantity', 'stock'],
}

const UNITS: Record<string, ProductUnit> = {
  'шт': 'pcs', 'шт.': 'pcs', 'pcs': 'pcs', 'л': 'l', 'l': 'l', 'літр': 'l', 'кг': 'kg', 'kg': 'kg',
  'компл': 'set', 'компл.': 'set', 'комплект': 'set', 'set': 'set', 'м': 'm', 'm': 'm', 'метр': 'm',
}

// Lower case, single spaces, no "(грн)" or ", грн" currency notes.
const normalise = (text: string): string =>
  text.toLocaleLowerCase('uk').replace(/\(.*?\)/g, '').replace(/,?\s*грн\.?/g, '').replace(/\s+/g, ' ').trim()

export const guessMapping = (headers: readonly string[]): ColumnMapping => {
  const names = headers.map(normalise)
  const mapping = {} as ColumnMapping
  for (const field of IMPORT_FIELDS) {
    const index = names.findIndex((name) => SYNONYMS[field].includes(name))
    mapping[field] = index === -1 ? null : index
  }
  return mapping
}

// A row as read from the spreadsheet, before matching.
export interface ImportRow {
  line: number
  fields: Omit<ImportFields, 'category'> & { categoryPath: string[] | null }
  barcodes: string[]
  quantity: number | null
  problems: ImportProblem[]
}

const text = (value: string | undefined): string | null => {
  const trimmed = value?.trim() ?? ''
  return trimmed === '' ? null : trimmed
}

// Reads each row's cells (line numbers count the header as line 1).
export const readRows = (rows: readonly (readonly string[])[], mapping: ColumnMapping): ImportRow[] => rows.map((cells, index) => {
  const problems: ImportProblem[] = []
  const cell = (field: ImportField) => (mapping[field] === null ? null : text(cells[mapping[field]]))
  const number = <T>(field: ImportField, schema: { safeParse: (value: string) => { success: true, data: T } | { success: false } }, problem: ImportProblem): T | null => {
    const value = cell(field)
    if (value === null) return null
    const parsed = schema.safeParse(value)
    if (parsed.success) return parsed.data
    problems.push(problem)
    return null
  }

  const barcodes = (cell('barcodes') ?? '').split(/[\s,;]+/).filter((code) => code !== '')
  if (barcodes.some((code) => !BarcodeTextSchema.safeParse(code).success)) problems.push('badBarcode')
  const category = cell('category')
  const unitText = cell('unit')
  const unit = unitText === null ? null : UNITS[normalise(unitText)] ?? null
  if (unitText !== null && unit === null) problems.push('badUnit')
  const costPriceMinor = number('costPrice', MoneyTextSchema, 'badCost')
  const salePriceMinor = number('salePrice', MoneyTextSchema, 'badPrice')
  const minStock = number('minStock', QuantityTextSchema, 'badMinStock')
  const quantity = number('quantity', QuantityTextSchema, 'badQuantity')

  return {
    line: index + 2,
    fields: {
      name: cell('name'),
      sku: cell('sku'),
      description: cell('description'),
      categoryPath: category === null ? null : category.split('/').map((part) => part.trim()).filter((part) => part !== ''),
      unit,
      costPriceMinor,
      salePriceMinor,
      minStock,
      locationNote: cell('locationNote'),
    },
    barcodes,
    quantity,
    problems,
  }
})

// How a category path is compared: "Оливи/Моторні" and "оливи / моторні" match.
export const pathKey = (path: readonly string[]): string => path.map(normalise).join(' / ')

export const planImport = (rows: readonly ImportRow[], catalog: ImportCatalog): ImportPlan => {
  const bySku = new Map(catalog.products.filter((product) => product.sku !== null).map((product) => [product.sku, product]))
  const byId = new Map(catalog.products.map((product) => [product.id, product]))
  const barcodeOwner = new Map(catalog.barcodes.map((barcode) => [barcode.barcode, barcode.productId]))
  const categoryByPath = new Map(catalog.categories.map((category) => [pathKey(category.path), category.id]))
  // A single name may mean a subcategory, when no other category has it.
  const leafCounts = new Map<string, Id[]>()
  for (const category of catalog.categories) {
    const leaf = normalise(category.path.at(-1) ?? '')
    leafCounts.set(leaf, [...leafCounts.get(leaf) ?? [], category.id])
  }
  const newCategories = new Map<string, string[]>()
  const seenSkus = new Set<string>()
  const seenBarcodes = new Set<string>()

  const resolveCategory = (path: string[]): CategoryRef | null => {
    if (path.length === 0) return null
    const key = pathKey(path)
    const existing = categoryByPath.get(key) ?? (path.length === 1 ? (leafCounts.get(key)?.length === 1 ? leafCounts.get(key)?.[0] : undefined) : undefined)
    if (existing !== undefined) return { id: existing }
    for (let depth = 1; depth <= path.length; depth += 1) {
      const prefix = path.slice(0, depth)
      if (!categoryByPath.has(pathKey(prefix)) && !newCategories.has(pathKey(prefix))) newCategories.set(pathKey(prefix), prefix)
    }
    return { create: key }
  }

  const planned = rows.map((row): PlannedRow => {
    const problems = [...row.problems]
    const { fields } = row
    const target = fields.sku === null
      ? row.barcodes.map((code) => barcodeOwner.get(code)).find((owner) => owner !== undefined)
      : bySku.get(fields.sku)?.id
    const product = target === undefined ? undefined : byId.get(target)

    if (fields.sku !== null) {
      if (seenSkus.has(fields.sku)) problems.push('duplicateSku')
      seenSkus.add(fields.sku)
      if (product?.deletedAt) problems.push('skuOfDeleted')
      const owner = bySku.get(fields.sku)
      if (product && owner && owner.id !== product.id) problems.push('skuTaken')
    }
    for (const code of row.barcodes) {
      if (seenBarcodes.has(code)) problems.push('duplicateBarcode')
      seenBarcodes.add(code)
      const owner = barcodeOwner.get(code)
      if (owner !== undefined && owner !== product?.id) problems.push('barcodeTaken')
    }
    if (!product && fields.name === null) problems.push('nameMissing')
    if (problems.length > 0) return { line: row.line, kind: 'error', problems: [...new Set(problems)] }

    const category = fields.categoryPath === null ? null : resolveCategory(fields.categoryPath)
    if (!product) {
      return {
        line: row.line,
        kind: 'create',
        fields: {
          name: fields.name ?? '',
          sku: fields.sku,
          description: fields.description,
          category,
          unit: fields.unit ?? 'pcs',
          costPriceMinor: fields.costPriceMinor,
          salePriceMinor: fields.salePriceMinor,
          minStock: fields.minStock,
          locationNote: fields.locationNote,
        },
        barcodes: row.barcodes,
        quantity: row.quantity,
      }
    }

    const changes: ProductUpdate = {}
    const compare = (key: keyof Omit<ImportFields, 'category'>) => {
      const value = fields[key]
      if (value !== null && value !== product[key]) (changes as Record<string, unknown>)[key] = value
    }
    ;(['name', 'sku', 'description', 'unit', 'costPriceMinor', 'salePriceMinor', 'minStock', 'locationNote'] as const).forEach(compare)
    if (category !== null && !('id' in category && category.id === product.categoryId)) changes.category = category
    const owned = new Set(catalog.barcodes.filter((barcode) => barcode.productId === product.id).map((barcode) => barcode.barcode))
    const newBarcodes = row.barcodes.filter((code) => !owned.has(code))
    const quantityIgnored = row.quantity !== null
    if (Object.keys(changes).length === 0 && newBarcodes.length === 0) {
      return { line: row.line, kind: 'unchanged', productId: product.id, quantityIgnored }
    }
    return { line: row.line, kind: 'update', productId: product.id, changes, newBarcodes, quantityIgnored }
  })

  return { rows: planned, newCategories: [...newCategories.values()] }
}
