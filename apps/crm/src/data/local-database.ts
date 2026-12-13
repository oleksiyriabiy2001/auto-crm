import type {
  AuditLogEntry,
  CashEntry,
  CashRegister,
  Category,
  Cursor,
  Id,
  OutboxEntry,
  Product,
  ProductBarcode,
  Receipt,
  Refund,
  Shift,
  ShopSettings,
  StockMovement,
  UtcTimestamp,
} from '@auto-crm/core'
import type { DexieOptions, EntityTable } from 'dexie'
import { Dexie } from 'dexie'

// `seq` keeps the push order; `operationId` lets the server's answer find
// the entry.
export type OutboxRow = OutboxEntry & { seq?: number, operationId: Id }

// The incrementally updated stock cache: the sum of a product's movements.
export interface StockLevelRow {
  productId: Id
  quantity: number
}

export type SyncStateRow
  = | { key: 'cursor', value: Cursor }
    | { key: 'lastSyncedAt', value: UtcTimestamp }
    | { key: 'auditCursor', value: Cursor }

// The device's copy of one shop. Each shop gets its own database, so data
// from two shops signed in on one device never mixes.
//
// IndexedDB cannot index booleans or null, so `deletedAt` and `isActive`
// are filtered in code, not by index.
export class LocalDatabase extends Dexie {
  categories!: EntityTable<Category, 'id'>
  products!: EntityTable<Product, 'id'>
  productBarcodes!: EntityTable<ProductBarcode, 'id'>
  stockMovements!: EntityTable<StockMovement, 'id'>
  stockLevels!: EntityTable<StockLevelRow, 'productId'>
  outbox!: EntityTable<OutboxRow, 'seq'>
  syncState!: EntityTable<SyncStateRow, 'key'>
  auditLog!: EntityTable<AuditLogEntry, 'id'>
  shopSettings!: EntityTable<ShopSettings, 'id'>
  cashRegisters!: EntityTable<CashRegister, 'id'>
  shifts!: EntityTable<Shift, 'id'>
  receipts!: EntityTable<Receipt, 'id'>
  refunds!: EntityTable<Refund, 'id'>
  cashEntries!: EntityTable<CashEntry, 'id'>

  // `options` lets tests pass an in-memory IndexedDB.
  constructor(tenantId: Id, options?: DexieOptions) {
    super(`auto-crm-${tenantId}`, options)
    this.version(1).stores({
      categories: 'id',
      products: 'id',
      productBarcodes: 'id, barcode, productId',
      stockMovements: 'id, productId',
      stockLevels: 'productId',
      outbox: '++seq, &operationId, [userId+status]',
      syncState: 'key',
    })
    // The audit log (AUD-1), newest first by `at`.
    this.version(2).stores({
      auditLog: 'id, at',
    })
    // Entries now carry the actor's name: pull the audit log again.
    this.version(3).stores({}).upgrade(async (tx) => {
      await tx.table('auditLog').clear()
      await tx.table('syncState').delete('auditCursor')
    })
    // The shop's settings (SET-1). An older app version may already have
    // pulled past the settings row, dropping a table it did not know, so the
    // shop is pulled again from the start. Pulled rows are written
    // idempotently, so nothing is counted twice.
    this.version(4).stores({
      shopSettings: 'id',
    }).upgrade(async (tx) => {
      await tx.table('syncState').delete('cursor')
    })
    // Cash registers, shifts and receipts. Pulled from the start again, for
    // the same reason as version 4.
    this.version(5).stores({
      cashRegisters: 'id',
      shifts: 'id',
      receipts: 'id',
    }).upgrade(async (tx) => {
      await tx.table('syncState').delete('cursor')
    })
    // Receipts' discounts: a new field, which an older app version dropped
    // from the receipts it pulled, so the shop is pulled again.
    this.version(6).stores({}).upgrade(async (tx) => {
      await tx.table('syncState').delete('cursor')
    })
    // Receipts' payments: an amount per method replaced the one method, so
    // stored receipts are pulled again in the new shape.
    this.version(7).stores({}).upgrade(async (tx) => {
      await tx.table('syncState').delete('cursor')
    })
    // Refunds for returned goods: pulled from the start again, as for any
    // new synced table.
    this.version(8).stores({
      refunds: 'id',
    }).upgrade(async (tx) => {
      await tx.table('syncState').delete('cursor')
    })
    // Cash put into a drawer or taken out, and receipts' cancellations:
    // pulled from the start again, as for any new synced table or column.
    this.version(9).stores({
      cashEntries: 'id',
    }).upgrade(async (tx) => {
      await tx.table('syncState').delete('cursor')
    })
  }
}
