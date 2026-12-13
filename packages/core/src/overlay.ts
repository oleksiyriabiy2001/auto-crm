import type { CashEntry, CashRegister, Category, Product, ProductBarcode, Receipt, Refund, Shift, ShopSettings, StockMovement } from './entities'
import type { Operation } from './operations'
import type { Id } from './primitives'

// The screen shows the server's rows with the user's unconfirmed outbox
// operations (pending and accepted, in push order) replayed on top. Rejected
// and discarded operations are never passed in, so their changes vanish.
//
// Accepted operations stay in the outbox until the pull that brings their rows
// back has finished, so while a pull is under way the server's row may already
// be local. Replay must not apply such an operation twice: creates and
// movements are skipped when their row exists, and updates, deletes and
// restores give the same result when repeated.

// `pending`: an unconfirmed operation touched the row ("not synced yet").
export type Overlaid<T> = T & { pending: boolean }

export interface CatalogRows {
  categories: readonly Category[]
  products: readonly Product[]
  barcodes: readonly ProductBarcode[]
}

export interface OverlaidCatalog {
  categories: Overlaid<Category>[]
  products: Overlaid<Product>[]
  barcodes: Overlaid<ProductBarcode>[]
}

// Who the replayed operations belong to: the outbox holds only the signed-in
// user's operations for one shop.
export interface ReplayContext {
  tenantId: Id
  userId: Id
}

type Row = Category | Product | ProductBarcode | CashRegister | Shift | Receipt | Refund | CashEntry

// The synced columns of a row that exists only on this device so far.
// Version 1 is what the server gives a new row.
const newRow = (id: Id, operation: Operation, { tenantId }: ReplayContext) => ({
  id,
  tenantId,
  createdAt: operation.clientTimestamp,
  updatedAt: operation.clientTimestamp,
  deletedAt: null,
  version: 1,
})

class Table<T extends Row> {
  private readonly rows: Map<Id, Overlaid<T>>

  constructor(rows: readonly T[]) {
    this.rows = new Map(rows.map((row) => [row.id, { ...row, pending: false }]))
  }

  get(id: Id): Overlaid<T> | undefined {
    return this.rows.get(id)
  }

  create(row: T): void {
    if (!this.rows.has(row.id)) this.rows.set(row.id, { ...row, pending: true })
  }

  // A row missing here was never created, or its create was rejected: the
  // operation will be rejected too, so there is nothing to show. zod's
  // `partial()` lets a field be `undefined`, which means unchanged.
  change(id: Id, changes: { [K in keyof T]?: T[K] | undefined }): void {
    const row = this.rows.get(id)
    if (!row) return
    const defined = Object.entries(changes).filter(([, value]) => value !== undefined)
    this.rows.set(id, { ...row, ...Object.fromEntries(defined), pending: true })
  }

  toArray(): Overlaid<T>[] {
    return [...this.rows.values()]
  }
}

export const replayCatalog = (
  rows: CatalogRows,
  operations: readonly Operation[],
  context: ReplayContext,
): OverlaidCatalog => {
  const categories = new Table(rows.categories)
  const products = new Table(rows.products)
  const barcodes = new Table(rows.barcodes)

  for (const operation of operations) {
    const at = operation.clientTimestamp
    switch (operation.type) {
      case 'category.create': {
        const { id, ...fields } = operation.payload
        categories.create({ ...newRow(id, operation, context), ...fields })
        break
      }
      case 'category.update':
        categories.change(operation.payload.id, { ...operation.payload.changes, updatedAt: at })
        break
      case 'category.delete':
        categories.change(operation.payload.id, { deletedAt: at, updatedAt: at })
        break
      case 'category.restore':
        categories.change(operation.payload.id, { deletedAt: null, updatedAt: at })
        break
      case 'product.create': {
        const { id, barcodes: productBarcodes, ...fields } = operation.payload
        products.create({ ...newRow(id, operation, context), ...fields })
        for (const { id: barcodeId, ...barcode } of productBarcodes) {
          barcodes.create({ ...newRow(barcodeId, operation, context), productId: id, ...barcode })
        }
        break
      }
      case 'product.update':
        products.change(operation.payload.id, { ...operation.payload.changes, updatedAt: at })
        break
      case 'product.delete':
        products.change(operation.payload.id, { deletedAt: at, updatedAt: at })
        break
      case 'product.restore':
        products.change(operation.payload.id, { deletedAt: null, updatedAt: at })
        break
      case 'barcode.add': {
        const { id, ...fields } = operation.payload
        barcodes.create({ ...newRow(id, operation, context), ...fields })
        break
      }
      case 'barcode.remove':
        barcodes.change(operation.payload.id, { deletedAt: at, updatedAt: at })
        break
      case 'stock.move':
      case 'settings.update':
      case 'register.create':
      case 'register.update':
      case 'register.delete':
      case 'shift.open':
      case 'shift.close':
      case 'receipt.create':
      case 'refund.create':
      case 'shift.correct':
      case 'receipt.correctPayments':
      case 'receipt.cancel':
      case 'cashEntry.create':
        break
    }
  }

  return { categories: categories.toArray(), products: products.toArray(), barcodes: barcodes.toArray() }
}

export interface ShiftRows {
  registers: readonly CashRegister[]
  shifts: readonly Shift[]
  receipts: readonly Receipt[]
  refunds: readonly Refund[]
  cashEntries: readonly CashEntry[]
}

export interface OverlaidShifts {
  registers: Overlaid<CashRegister>[]
  shifts: Overlaid<Shift>[]
  receipts: Overlaid<Receipt>[]
  refunds: Overlaid<Refund>[]
  cashEntries: Overlaid<CashEntry>[]
}

// Registers, shifts, receipts, refunds and cash entries with the user's
// unconfirmed operations on top. Opening a shift that exists already (another
// device opened it) joins it, as on the server; closing a closed shift, or
// cancelling a cancelled receipt, changes nothing.
export const replayShifts = (rows: ShiftRows, operations: readonly Operation[], context: ReplayContext): OverlaidShifts => {
  const registers = new Table(rows.registers)
  const shifts = new Table(rows.shifts)
  const receipts = new Table(rows.receipts)
  const refunds = new Table(rows.refunds)
  const cashEntries = new Table(rows.cashEntries)

  for (const operation of operations) {
    const at = operation.clientTimestamp
    switch (operation.type) {
      case 'register.create': {
        const { id, ...fields } = operation.payload
        registers.create({ ...newRow(id, operation, context), ...fields })
        break
      }
      case 'register.update':
        registers.change(operation.payload.id, { ...operation.payload.changes, updatedAt: at })
        break
      case 'register.delete':
        registers.change(operation.payload.id, { deletedAt: at, updatedAt: at })
        break
      case 'shift.open': {
        const { id, ...fields } = operation.payload
        shifts.create({
          ...newRow(id, operation, context),
          ...fields,
          openedBy: context.userId,
          closedAt: null,
          closedBy: null,
          closingCashMinor: null,
        })
        break
      }
      case 'shift.close': {
        const { id, closingCashMinor, closedAt } = operation.payload
        if (shifts.get(id)?.closedAt === null) {
          shifts.change(id, { closingCashMinor, closedAt, closedBy: context.userId, updatedAt: at })
        }
        break
      }
      case 'receipt.create': {
        const { id, shiftId, payments, discountMinor, currency, occurredAt } = operation.payload
        receipts.create({
          ...newRow(id, operation, context),
          shiftId,
          payments,
          discountMinor,
          currency,
          occurredAt,
          createdBy: context.userId,
          cancelledAt: null,
          cancelledBy: null,
        })
        break
      }
      case 'refund.create': {
        const { id, shiftId, payments, currency, occurredAt } = operation.payload
        refunds.create({ ...newRow(id, operation, context), shiftId, payments, currency, occurredAt, createdBy: context.userId })
        break
      }
      case 'shift.correct': {
        const { id, openingCashMinor, closingCashMinor } = operation.payload
        // The counted cash is corrected only once someone counted it.
        const closedAt = shifts.get(id)?.closedAt
        const counted = closedAt === undefined || closedAt === null ? undefined : closingCashMinor
        shifts.change(id, { openingCashMinor, closingCashMinor: counted, updatedAt: at })
        break
      }
      case 'receipt.correctPayments': {
        const { id, payments } = operation.payload
        if (receipts.get(id)?.cancelledAt === null) receipts.change(id, { payments, updatedAt: at })
        break
      }
      case 'receipt.cancel': {
        const { id, cancelledAt } = operation.payload
        if (receipts.get(id)?.cancelledAt === null) receipts.change(id, { cancelledAt, cancelledBy: context.userId, updatedAt: at })
        break
      }
      case 'cashEntry.create': {
        const { id, ...fields } = operation.payload
        cashEntries.create({ ...newRow(id, operation, context), ...fields, createdBy: context.userId })
        break
      }
      case 'category.create':
      case 'category.update':
      case 'category.delete':
      case 'category.restore':
      case 'product.create':
      case 'product.update':
      case 'product.delete':
      case 'product.restore':
      case 'barcode.add':
      case 'barcode.remove':
      case 'stock.move':
      case 'settings.update':
        break
    }
  }

  return {
    registers: registers.toArray(),
    shifts: shifts.toArray(),
    receipts: receipts.toArray(),
    refunds: refunds.toArray(),
    cashEntries: cashEntries.toArray(),
  }
}

// The shop's settings with the user's unconfirmed edits on top. The server
// creates the row, so before the first pull there is nothing to show: an edit
// made then is replayed once the row arrives.
export const replaySettings = (
  row: ShopSettings | undefined,
  operations: readonly Operation[],
): Overlaid<ShopSettings> | undefined => {
  if (!row) return undefined
  let settings: Overlaid<ShopSettings> = { ...row, pending: false }
  for (const operation of operations) {
    if (operation.type !== 'settings.update' || operation.payload.id !== row.id) continue
    const defined = Object.entries(operation.payload.changes).filter(([, value]) => value !== undefined)
    settings = { ...settings, ...Object.fromEntries(defined), updatedAt: operation.clientTimestamp, pending: true }
  }
  return settings
}

// The user's movements the local ledger does not hold yet. `knownIds` are the
// operations' movement ids already in the ledger; those are skipped so a
// movement is never counted twice.
export const pendingMovements = (
  operations: readonly Operation[],
  knownIds: ReadonlySet<Id>,
  context: ReplayContext,
): Overlaid<StockMovement>[] => {
  const movements: Overlaid<StockMovement>[] = []
  for (const operation of operations) {
    if (operation.type === 'stock.move' && !knownIds.has(operation.payload.id)) {
      const { id, ...fields } = operation.payload
      movements.push({
        ...newRow(id, operation, context),
        ...fields,
        createdBy: context.userId,
        deviceId: operation.deviceId,
        sourceType: null,
        sourceId: null,
        pending: true,
      })
    }
    // A receipt's lines are sales, a refund's lines returns, a cancelled
    // receipt's lines cancels, at the receipt's time.
    if (operation.type === 'receipt.create' || operation.type === 'refund.create' || operation.type === 'receipt.cancel') {
      const { id: sourceId, currency, occurredAt, lines } = operation.payload
      const type = operation.type === 'receipt.create' ? 'sale' : operation.type === 'refund.create' ? 'return' : 'cancel'
      for (const line of lines) {
        if (knownIds.has(line.id)) continue
        movements.push({
          ...newRow(line.id, operation, context),
          productId: line.productId,
          quantityDelta: line.quantityDelta,
          unitPriceMinor: line.unitPriceMinor,
          unitCostMinor: line.unitCostMinor,
          type,
          currency,
          note: null,
          occurredAt,
          createdBy: context.userId,
          deviceId: operation.deviceId,
          sourceType: type === 'return' ? 'refund' : 'receipt',
          sourceId,
          pending: true,
        })
      }
    }
  }
  return movements
}

// The ids of the movements an operation adds to the ledger, so a caller can
// tell which of them the ledger holds already.
export const operationMovementIds = (operation: Operation): Id[] => {
  switch (operation.type) {
    case 'stock.move':
      return [operation.payload.id]
    case 'receipt.create':
    case 'refund.create':
    case 'receipt.cancel':
      return operation.payload.lines.map((line) => line.id)
    case 'category.create':
    case 'category.update':
    case 'category.delete':
    case 'category.restore':
    case 'product.create':
    case 'product.update':
    case 'product.delete':
    case 'product.restore':
    case 'barcode.add':
    case 'barcode.remove':
    case 'settings.update':
    case 'register.create':
    case 'register.update':
    case 'register.delete':
    case 'shift.open':
    case 'shift.close':
    case 'shift.correct':
    case 'receipt.correctPayments':
    case 'cashEntry.create':
      return []
  }
}
