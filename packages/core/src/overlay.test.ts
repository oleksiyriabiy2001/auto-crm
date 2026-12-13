import { describe, expect, it } from 'vitest'
import type { CashRegister, Category, Product, ProductBarcode, Receipt, Shift, ShopSettings } from './entities'
import type { Operation } from './operations'
import type { CatalogRows } from './overlay'
import { operationMovementIds, pendingMovements, replayCatalog, replaySettings, replayShifts } from './overlay'
import { cancelMovementId, shiftId } from './shifts'

const context = {
  tenantId: '01890a5d-ac96-774b-bcce-b30209900001',
  userId: '01890a5d-ac96-774b-bcce-b30209900002',
}
const deviceId = '01890a5d-ac96-774b-bcce-b30209900003'
const serverTime = '2026-11-20T09:00:00Z'
const at = '2026-11-21T10:00:00Z'

// Readable ids: `uuid(7)` → ...000000000007.
const uuid = (n: number): string => `01890a5d-ac96-774b-bcce-${String(n).padStart(12, '0')}`

const synced = (id: string) => ({
  id,
  tenantId: context.tenantId,
  createdAt: serverTime,
  updatedAt: serverTime,
  deletedAt: null,
  version: 3,
})

const productFields = {
  sku: null,
  name: 'Фільтр масляний',
  description: null,
  categoryId: null,
  unit: 'pcs',
  costPriceMinor: 15_000,
  salePriceMinor: 25_000,
  currency: 'UAH',
  minStock: null,
  locationNote: null,
  isActive: true,
} as const

const category = (id: string, fields: Partial<Category> = {}): Category => ({
  ...synced(id),
  name: 'Фільтри',
  parentId: null,
  ...fields,
})
const product = (id: string, fields: Partial<Product> = {}): Product => ({
  ...synced(id),
  ...productFields,
  ...fields,
})
const barcode = (id: string, productId: string, code: string): ProductBarcode => ({
  ...synced(id),
  productId,
  barcode: code,
  symbology: 'ean13',
})

let nextOperation = 1000
const op = <T extends Operation['type']>(
  type: T,
  payload: Extract<Operation, { type: T }>['payload'],
  baseVersion?: number,
): Operation => ({
  id: uuid(nextOperation++),
  clientTimestamp: at,
  deviceId,
  type,
  payload,
  ...(baseVersion === undefined ? {} : { baseVersion }),
}) as Operation

const empty: CatalogRows = { categories: [], products: [], barcodes: [] }

describe('replayCatalog', () => {
  it('returns the server rows unchanged and not pending without operations', () => {
    const rows = { categories: [category(uuid(1))], products: [product(uuid(2))], barcodes: [barcode(uuid(3), uuid(2), '4820000000001')] }
    const result = replayCatalog(rows, [], context)
    expect(result.categories).toStrictEqual([{ ...rows.categories[0], pending: false }])
    expect(result.products).toStrictEqual([{ ...rows.products[0], pending: false }])
    expect(result.barcodes).toStrictEqual([{ ...rows.barcodes[0], pending: false }])
  })

  it('adds a created category as a new pending row', () => {
    const result = replayCatalog(empty, [op('category.create', { id: uuid(1), name: 'Оливи', parentId: null })], context)
    expect(result.categories).toStrictEqual([{
      id: uuid(1),
      tenantId: context.tenantId,
      createdAt: at,
      updatedAt: at,
      deletedAt: null,
      version: 1,
      name: 'Оливи',
      parentId: null,
      pending: true,
    }])
  })

  it('adds a created product and its barcodes', () => {
    const result = replayCatalog(empty, [op('product.create', {
      id: uuid(1),
      ...productFields,
      barcodes: [{ id: uuid(2), barcode: '4820000000001', symbology: 'ean13' }],
    })], context)
    expect(result.products).toStrictEqual([{ ...product(uuid(1)), createdAt: at, updatedAt: at, version: 1, pending: true }])
    expect(result.barcodes).toStrictEqual([{ ...barcode(uuid(2), uuid(1), '4820000000001'), createdAt: at, updatedAt: at, version: 1, pending: true }])
  })

  it('merges only the changed fields of an update and keeps the version', () => {
    const rows = { ...empty, products: [product(uuid(1))], categories: [category(uuid(2))] }
    const result = replayCatalog(rows, [
      op('product.update', { id: uuid(1), changes: { name: 'Фільтр повітряний', salePriceMinor: 30_000 } }, 3),
      op('category.update', { id: uuid(2), changes: { parentId: null, name: 'Оливи' } }, 3),
    ], context)
    expect(result.products).toStrictEqual([{ ...product(uuid(1)), name: 'Фільтр повітряний', salePriceMinor: 30_000, updatedAt: at, pending: true }])
    expect(result.categories).toStrictEqual([{ ...category(uuid(2)), name: 'Оливи', updatedAt: at, pending: true }])
  })

  it('soft-deletes and restores categories and products', () => {
    const rows = {
      ...empty,
      categories: [category(uuid(1)), category(uuid(2), { deletedAt: serverTime })],
      products: [product(uuid(3)), product(uuid(4), { deletedAt: serverTime })],
    }
    const result = replayCatalog(rows, [
      op('category.delete', { id: uuid(1) }, 3),
      op('category.restore', { id: uuid(2) }, 3),
      op('product.delete', { id: uuid(3) }, 3),
      op('product.restore', { id: uuid(4) }, 3),
    ], context)
    expect(result.categories.map((row) => [row.deletedAt, row.pending])).toStrictEqual([[at, true], [null, true]])
    expect(result.products.map((row) => [row.deletedAt, row.pending])).toStrictEqual([[at, true], [null, true]])
  })

  it('adds and removes barcodes', () => {
    const rows = { ...empty, products: [product(uuid(1))], barcodes: [barcode(uuid(2), uuid(1), '4820000000001')] }
    const result = replayCatalog(rows, [
      op('barcode.remove', { id: uuid(2) }),
      op('barcode.add', { id: uuid(3), productId: uuid(1), barcode: '4820000000002', symbology: null }),
    ], context)
    expect(result.barcodes).toStrictEqual([
      { ...barcode(uuid(2), uuid(1), '4820000000001'), deletedAt: at, updatedAt: at, pending: true },
      { ...synced(uuid(3)), createdAt: at, updatedAt: at, version: 1, productId: uuid(1), barcode: '4820000000002', symbology: null, pending: true },
    ])
  })

  it('applies operations in order: a row created and edited on this device', () => {
    const result = replayCatalog(empty, [
      op('product.create', { id: uuid(1), ...productFields, barcodes: [] }),
      op('product.update', { id: uuid(1), changes: { name: 'Свічка запалювання' } }, 1),
      op('product.delete', { id: uuid(1) }, 1),
    ], context)
    expect(result.products).toStrictEqual([expect.objectContaining({ name: 'Свічка запалювання', deletedAt: at, pending: true })])
  })

  it('ignores edits of a row that does not exist (its create was rejected)', () => {
    const result = replayCatalog(empty, [
      op('product.update', { id: uuid(1), changes: { name: 'Нове' } }, 1),
      op('category.delete', { id: uuid(2) }, 1),
      op('barcode.remove', { id: uuid(3) }),
    ], context)
    expect(result).toStrictEqual({ categories: [], products: [], barcodes: [] })
  })

  it('does not let a create overwrite the server row when a pull already brought it back', () => {
    // The server row was edited on another device after the create.
    const rows = {
      categories: [category(uuid(1), { name: 'Мастила' })],
      products: [product(uuid(2), { name: 'Змінено іншим' })],
      barcodes: [barcode(uuid(3), uuid(2), '4820000000001')],
    }
    const result = replayCatalog(rows, [
      op('category.create', { id: uuid(1), name: 'Оливи', parentId: null }),
      op('product.create', { id: uuid(2), ...productFields, barcodes: [{ id: uuid(3), barcode: '4820000000009', symbology: null }] }),
      op('barcode.add', { id: uuid(3), productId: uuid(2), barcode: '4820000000009', symbology: null }),
    ], context)
    expect(result.categories[0]?.name).toBe('Мастила')
    expect(result.products[0]?.name).toBe('Змінено іншим')
    expect(result.barcodes.map((row) => row.barcode)).toStrictEqual(['4820000000001'])
  })

  it('gives the same result when an update, delete or restore is replayed on its own server row', () => {
    const operations = [
      op('product.update', { id: uuid(1), changes: { name: 'Фільтр повітряний' } }, 3),
      op('product.delete', { id: uuid(1) }, 3),
    ]
    const before = replayCatalog({ ...empty, products: [product(uuid(1))] }, operations, context)
    const pulled = { ...empty, products: [product(uuid(1), { name: 'Фільтр повітряний', deletedAt: at, updatedAt: at })] }
    const after = replayCatalog(pulled, operations, context)
    expect(after.products).toStrictEqual(before.products)
  })

  it('treats an undefined field in the changes as unchanged', () => {
    const rows = { ...empty, products: [product(uuid(1))] }
    const result = replayCatalog(rows, [op('product.update', { id: uuid(1), changes: { name: undefined, salePriceMinor: 1 } }, 3)], context)
    expect(result.products[0]?.name).toBe('Фільтр масляний')
  })

  it('does not change the input rows', () => {
    const rows = { ...empty, products: [product(uuid(1))] }
    replayCatalog(rows, [op('product.update', { id: uuid(1), changes: { name: 'Нове' } }, 3)], context)
    expect(rows.products[0]?.name).toBe('Фільтр масляний')
  })
})

describe('pendingMovements', () => {
  const move = (id: string, quantityDelta: number) => op('stock.move', {
    id,
    productId: uuid(1),
    type: quantityDelta > 0 ? 'receive' : 'sale',
    quantityDelta,
    unitCostMinor: 15_000,
    unitPriceMinor: 25_000,
    currency: 'UAH',
    note: null,
    occurredAt: at,
  })

  it('turns stock.move operations into pending ledger rows', () => {
    const result = pendingMovements([move(uuid(10), 5)], new Set(), context)
    expect(result).toStrictEqual([{
      id: uuid(10),
      tenantId: context.tenantId,
      createdAt: at,
      updatedAt: at,
      deletedAt: null,
      version: 1,
      productId: uuid(1),
      type: 'receive',
      quantityDelta: 5,
      unitCostMinor: 15_000,
      unitPriceMinor: 25_000,
      currency: 'UAH',
      note: null,
      occurredAt: at,
      createdBy: context.userId,
      deviceId,
      sourceType: null,
      sourceId: null,
      pending: true,
    }])
  })

  it('skips movements the ledger already holds, so none is counted twice', () => {
    const result = pendingMovements([move(uuid(10), 5), move(uuid(11), -2)], new Set([uuid(10)]), context)
    expect(result.map((row) => row.id)).toStrictEqual([uuid(11)])
  })

  it('turns a refund\'s lines into pending returns that point at the refund', () => {
    const refund = op('refund.create', {
      id: uuid(60),
      shiftId: uuid(30),
      payments: { cashMinor: 20_000, cardMinor: 0, transferMinor: 0 },
      currency: 'UAH',
      occurredAt: at,
      lines: [{ id: uuid(61), productId: uuid(1), quantityDelta: 1, unitPriceMinor: 25_000, unitCostMinor: 15_000 }],
    })
    expect(pendingMovements([refund], new Set(), context)).toMatchObject([{
      id: uuid(61),
      type: 'return',
      quantityDelta: 1,
      unitPriceMinor: 25_000,
      sourceType: 'refund',
      sourceId: uuid(60),
      pending: true,
    }])
    expect(operationMovementIds(refund)).toStrictEqual([uuid(61)])
    expect(replayShifts({ registers: [], shifts: [], receipts: [], refunds: [], cashEntries: [] }, [refund], context).refunds).toMatchObject([{
      id: uuid(60),
      shiftId: uuid(30),
      payments: { cashMinor: 20_000 },
      createdBy: context.userId,
      pending: true,
    }])
  })

  it('turns a cancelled receipt\'s lines into pending cancels at the receipt\'s time, skipping those the ledger holds', () => {
    const cancel = op('receipt.cancel', {
      id: uuid(20),
      cancelledAt: at,
      occurredAt: '2026-11-20T09:00:00Z',
      currency: 'UAH',
      lines: [
        { id: cancelMovementId(uuid(21)), saleMovementId: uuid(21), productId: uuid(1), quantityDelta: 2, unitPriceMinor: 25_000, unitCostMinor: 15_000 },
        { id: cancelMovementId(uuid(22)), saleMovementId: uuid(22), productId: uuid(2), quantityDelta: 1, unitPriceMinor: null, unitCostMinor: null },
      ],
    })
    expect(pendingMovements([cancel], new Set([cancelMovementId(uuid(22))]), context)).toMatchObject([{
      id: cancelMovementId(uuid(21)),
      type: 'cancel',
      productId: uuid(1),
      quantityDelta: 2,
      unitPriceMinor: 25_000,
      unitCostMinor: 15_000,
      occurredAt: '2026-11-20T09:00:00Z',
      sourceType: 'receipt',
      sourceId: uuid(20),
      pending: true,
    }])
    expect(operationMovementIds(cancel)).toStrictEqual([cancelMovementId(uuid(21)), cancelMovementId(uuid(22))])
  })

  it('ignores other operation types', () => {
    const result = pendingMovements([op('product.delete', { id: uuid(1) }, 3), move(uuid(10), -1)], new Set(), context)
    expect(result.map((row) => row.quantityDelta)).toStrictEqual([-1])
  })

  it('turns a receipt\'s lines into pending sales that point at the receipt', () => {
    const receipt = op('receipt.create', {
      id: uuid(20),
      shiftId: uuid(30),
      payments: { cashMinor: 0, cardMinor: 50_000, transferMinor: 0 },
      discountMinor: 0,
      currency: 'UAH',
      occurredAt: at,
      lines: [
        { id: uuid(21), productId: uuid(1), quantityDelta: -2, unitPriceMinor: 25_000, unitCostMinor: 15_000 },
        { id: uuid(22), productId: uuid(2), quantityDelta: -0.5, unitPriceMinor: null, unitCostMinor: null },
      ],
    })
    const result = pendingMovements([receipt], new Set([uuid(22)]), context)
    expect(result).toStrictEqual([{
      id: uuid(21),
      tenantId: context.tenantId,
      createdAt: at,
      updatedAt: at,
      deletedAt: null,
      version: 1,
      productId: uuid(1),
      type: 'sale',
      quantityDelta: -2,
      unitCostMinor: 15_000,
      unitPriceMinor: 25_000,
      currency: 'UAH',
      note: null,
      occurredAt: at,
      createdBy: context.userId,
      deviceId,
      sourceType: 'receipt',
      sourceId: uuid(20),
      pending: true,
    }])
    expect(operationMovementIds(receipt)).toStrictEqual([uuid(21), uuid(22)])
    expect(operationMovementIds(move(uuid(10), 1))).toStrictEqual([uuid(10)])
    expect(operationMovementIds(op('product.delete', { id: uuid(1) }, 3))).toStrictEqual([])
  })
})

describe('replayShifts', () => {
  const REGISTER = uuid(40)
  const SHIFT = shiftId(REGISTER, '2026-12-12')
  const register: CashRegister = { ...synced(REGISTER), name: 'Каса 1' }
  const open = (openingCashMinor: number) => op('shift.open', {
    id: SHIFT,
    registerId: REGISTER,
    day: '2026-12-12',
    openingCashMinor,
    currency: 'UAH',
    openedAt: at,
  })
  const close = (closingCashMinor: number, closedAt = at) => op('shift.close', { id: SHIFT, closingCashMinor, closedAt })
  const serverShift = (fields: Partial<Shift> = {}): Shift => ({
    ...synced(SHIFT),
    registerId: REGISTER,
    day: '2026-12-12',
    openedAt: serverTime,
    openedBy: uuid(99),
    openingCashMinor: 30_000,
    currency: 'UAH',
    closedAt: null,
    closedBy: null,
    closingCashMinor: null,
    ...fields,
  })
  const empty = { registers: [register], shifts: [], receipts: [], refunds: [], cashEntries: [] }

  it('adds, renames and deletes registers', () => {
    const result = replayShifts(empty, [
      op('register.create', { id: uuid(41), name: 'Каса 2' }),
      op('register.update', { id: REGISTER, changes: { name: 'Головна' } }, 3),
      op('register.delete', { id: uuid(41) }, 1),
    ], context)
    expect(result.registers.map((row) => [row.name, row.deletedAt !== null, row.pending])).toStrictEqual([
      ['Головна', false, true],
      ['Каса 2', true, true],
    ])
  })

  it('opens a shift by this user, and closes it once', () => {
    const result = replayShifts(empty, [open(50_000), close(70_000), close(1)], context)
    expect(result.shifts).toStrictEqual([{
      ...serverShift(),
      createdAt: at,
      updatedAt: at,
      version: 1,
      openedAt: at,
      openedBy: context.userId,
      openingCashMinor: 50_000,
      closedAt: at,
      closedBy: context.userId,
      closingCashMinor: 70_000,
      pending: true,
    }])
  })

  it('joins a shift another device opened first, keeping its opening cash', () => {
    const result = replayShifts({ ...empty, shifts: [serverShift()] }, [open(50_000)], context)
    expect(result.shifts).toStrictEqual([{ ...serverShift(), pending: false }])
  })

  it('leaves a shift another device closed as it was', () => {
    const closed = serverShift({ closedAt: serverTime, closedBy: uuid(99), closingCashMinor: 40_000 })
    const result = replayShifts({ ...empty, shifts: [closed] }, [close(70_000)], context)
    expect(result.shifts).toStrictEqual([{ ...closed, pending: false }])
  })

  it('adds a receipt by this user, its lines left to the ledger', () => {
    const result = replayShifts(empty, [op('receipt.create', {
      id: uuid(50),
      shiftId: SHIFT,
      payments: { cashMinor: 25_000, cardMinor: 0, transferMinor: 0 },
      discountMinor: 0,
      currency: 'UAH',
      occurredAt: at,
      lines: [{ id: uuid(51), productId: uuid(1), quantityDelta: -1, unitPriceMinor: 25_000, unitCostMinor: null }],
    })], context)
    expect(result.receipts).toStrictEqual([{
      id: uuid(50),
      tenantId: context.tenantId,
      createdAt: at,
      updatedAt: at,
      deletedAt: null,
      version: 1,
      shiftId: SHIFT,
      payments: { cashMinor: 25_000, cardMinor: 0, transferMinor: 0 },
      discountMinor: 0,
      currency: 'UAH',
      occurredAt: at,
      createdBy: context.userId,
      cancelledAt: null,
      cancelledBy: null,
      pending: true,
    }])
  })
  const serverReceipt = (fields: Partial<Receipt> = {}): Receipt => ({
    ...synced(uuid(50)),
    shiftId: SHIFT,
    payments: { cashMinor: 25_000, cardMinor: 0, transferMinor: 0 },
    discountMinor: 0,
    currency: 'UAH',
    occurredAt: serverTime,
    createdBy: uuid(99),
    cancelledAt: null,
    cancelledBy: null,
    ...fields,
  })
  const card = { cashMinor: 0, cardMinor: 25_000, transferMinor: 0 }

  it('corrects the opening cash, and the counted cash only once someone counted it', () => {
    const open = replayShifts({ ...empty, shifts: [serverShift()] }, [op('shift.correct', { id: SHIFT, openingCashMinor: 25_000, closingCashMinor: 1 })], context)
    expect(open.shifts).toMatchObject([{ openingCashMinor: 25_000, closingCashMinor: null, pending: true }])

    const closed = serverShift({ closedAt: serverTime, closedBy: uuid(99), closingCashMinor: 40_000 })
    const counted = replayShifts({ ...empty, shifts: [closed] }, [op('shift.correct', { id: SHIFT, closingCashMinor: 41_000 })], context)
    expect(counted.shifts).toMatchObject([{ openingCashMinor: 30_000, closingCashMinor: 41_000, pending: true }])
  })

  it('corrects a standing receipt\'s payments, not a cancelled one\'s', () => {
    const correct = op('receipt.correctPayments', { id: uuid(50), payments: card })
    expect(replayShifts({ ...empty, receipts: [serverReceipt()] }, [correct], context).receipts)
      .toMatchObject([{ payments: card, pending: true }])
    const cancelled = serverReceipt({ cancelledAt: serverTime, cancelledBy: uuid(99) })
    expect(replayShifts({ ...empty, receipts: [cancelled] }, [correct], context).receipts)
      .toStrictEqual([{ ...cancelled, pending: false }])
  })

  it('cancels a receipt once, as this user', () => {
    const cancel = (cancelledAt: string) => op('receipt.cancel', {
      id: uuid(50),
      cancelledAt,
      occurredAt: serverTime,
      currency: 'UAH',
      lines: [{ id: cancelMovementId(uuid(51)), saleMovementId: uuid(51), productId: uuid(1), quantityDelta: 1, unitPriceMinor: 25_000, unitCostMinor: null }],
    })
    const result = replayShifts({ ...empty, receipts: [serverReceipt()] }, [cancel(at), cancel('2026-11-21T11:00:00Z')], context)
    expect(result.receipts).toMatchObject([{ cancelledAt: at, cancelledBy: context.userId, pending: true }])
    const other = serverReceipt({ cancelledAt: serverTime, cancelledBy: uuid(99) })
    expect(replayShifts({ ...empty, receipts: [other] }, [cancel(at)], context).receipts).toStrictEqual([{ ...other, pending: false }])
  })

  it('adds a cash entry by this user', () => {
    const result = replayShifts(empty, [op('cashEntry.create', {
      id: uuid(70),
      shiftId: SHIFT,
      kind: 'out',
      amountMinor: 5_000,
      note: 'Постачальнику',
      currency: 'UAH',
      occurredAt: at,
    })], context)
    expect(result.cashEntries).toMatchObject([{ id: uuid(70), kind: 'out', amountMinor: 5_000, createdBy: context.userId, pending: true }])
  })
})

describe('replaySettings', () => {
  const settings: ShopSettings = {
    ...synced(context.tenantId),
    displayName: 'Автозапчастини',
    legalName: null,
    address: null,
    phone: null,
    email: null,
    taxId: null,
    iban: null,
    defaultMinStock: null,
    shiftsEnabled: false,
  }

  it('returns the server row unchanged and not pending without operations', () => {
    expect(replaySettings(settings, [])).toStrictEqual({ ...settings, pending: false })
  })

  it('applies edits in order, field by field, and marks the row pending', () => {
    const result = replaySettings(settings, [
      op('settings.update', { id: context.tenantId, changes: { phone: '+380 44 000 00 00', defaultMinStock: 2 } }, 3),
      op('settings.update', { id: context.tenantId, changes: { defaultMinStock: null } }, 3),
    ])
    expect(result).toStrictEqual({
      ...settings,
      phone: '+380 44 000 00 00',
      defaultMinStock: null,
      updatedAt: at,
      pending: true,
    })
  })

  it('ignores other operations', () => {
    const result = replaySettings(settings, [op('category.create', { id: uuid(1), name: 'Оливи', parentId: null })])
    expect(result?.pending).toBe(false)
  })

  it('shows nothing before the first pull brings the row', () => {
    expect(replaySettings(undefined, [op('settings.update', { id: context.tenantId, changes: { phone: '1' } }, 1)])).toBeUndefined()
  })
})
