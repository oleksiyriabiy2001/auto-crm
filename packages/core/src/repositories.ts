import type { AuditLogEntry, CashEntry, CashRegister, Category, Product, ProductBarcode, Receipt, Refund, Shift, ShopSettings, StockMovement } from './entities'
import type { AuthSession } from './gateway'
import type { Operation } from './operations'
import type { Id, UtcTimestamp } from './primitives'
import type { BootstrapResponse, Cursor, RejectReason } from './sync'

// Local database interfaces. Implementations live in the app (Dexie), so
// services never touch storage or the network directly. Rows are stored as
// they arrive, tombstones included: callers filter on `deletedAt`.

// Runs `work` atomically: every repository call inside it commits together or
// not at all, so a local change is never saved without its outbox entry.
// Await only repository calls inside `work`, never the network.
export interface TransactionRunner {
  run: <T>(work: () => Promise<T>) => Promise<T>
}

export interface CategoryRepository {
  get: (id: Id) => Promise<Category | undefined>
  list: () => Promise<Category[]>
  put: (category: Category) => Promise<void>
}

export interface ProductRepository {
  get: (id: Id) => Promise<Product | undefined>
  list: () => Promise<Product[]>
  put: (product: Product) => Promise<void>
}

export interface ProductBarcodeRepository {
  list: () => Promise<ProductBarcode[]>
  // The live (not removed) barcode row, if any.
  findByBarcode: (barcode: string) => Promise<ProductBarcode | undefined>
  listByProduct: (productId: Id) => Promise<ProductBarcode[]>
  put: (barcode: ProductBarcode) => Promise<void>
}

// Append-only: there is no update or delete.
export interface StockMovementRepository {
  listByProduct: (productId: Id) => Promise<StockMovement[]>
  // The whole ledger, for reports computed on the device.
  list: () => Promise<StockMovement[]>
  // Ignores a movement whose id is already stored, so a pull that returns
  // the device's own movement never counts it twice.
  add: (movement: StockMovement) => Promise<void>
  has: (id: Id) => Promise<boolean>
  // Current quantity from the incrementally updated local cache.
  getQuantity: (productId: Id) => Promise<number>
  // Every product's cached quantity; a product with no movements is absent.
  listQuantities: () => Promise<Map<Id, number>>
}

// The shop's one settings row (SET-1), written only by pull.
export interface ShopSettingsRepository {
  // Undefined until the first pull brings it.
  get: () => Promise<ShopSettings | undefined>
  put: (settings: ShopSettings) => Promise<void>
}

// Cash registers, deleted ones included.
export interface CashRegisterRepository {
  list: () => Promise<CashRegister[]>
  put: (register: CashRegister) => Promise<void>
}

export interface ShiftRepository {
  list: () => Promise<Shift[]>
  put: (shift: Shift) => Promise<void>
}

// A pull adds receipts, and brings an admin's correction or cancellation.
export interface ReceiptRepository {
  list: () => Promise<Receipt[]>
  put: (receipt: Receipt) => Promise<void>
}

// Never edited: a pull only adds refunds.
export interface RefundRepository {
  list: () => Promise<Refund[]>
  put: (refund: Refund) => Promise<void>
}

// Never edited: a pull only adds cash entries.
export interface CashEntryRepository {
  list: () => Promise<CashEntry[]>
  put: (entry: CashEntry) => Promise<void>
}

// pending: not confirmed by the server yet.
// accepted: confirmed, kept until the pull that brings its rows back, so the
//   screen never shows the old value in between.
// rejected: refused by the server; the "needs attention" list.
export type OutboxEntry
  = | { operation: Operation, userId: Id, status: 'pending' }
    | { operation: Operation, userId: Id, status: 'accepted' }
    | { operation: Operation, userId: Id, status: 'rejected', reason: RejectReason }

export interface OutboxRepository {
  add: (entry: OutboxEntry) => Promise<void>
  // In the order they were added: the sync engine pushes them in this order.
  listPending: (userId: Id) => Promise<OutboxEntry[]>
  // Pending and accepted, in the order they were added: what the screen
  // replays on top of the server's rows.
  listUnconfirmed: (userId: Id) => Promise<OutboxEntry[]>
  // The "needs attention" list.
  listRejected: (userId: Id) => Promise<OutboxEntry[]>
  markAccepted: (operationIds: readonly Id[]) => Promise<void>
  markRejected: (operationId: Id, reason: RejectReason) => Promise<void>
  // Retry from "needs attention": back in the queue under the same id. The
  // server records an id only once applied, so a rejected one is not a duplicate.
  // It keeps its original place, so it goes out before later changes.
  markPending: (operationId: Id) => Promise<void>
  // Called once a pull has brought the accepted operations' rows back.
  removeAccepted: (userId: Id) => Promise<void>
  remove: (operationId: Id) => Promise<void>
}

// The server's audit log (AUD-1), written only by the sync engine.
export interface AuditLogRepository {
  // Newest first.
  list: () => Promise<AuditLogEntry[]>
  put: (entry: AuditLogEntry) => Promise<void>
}

// Where the next pull starts. Null before the first pull.
export interface SyncStateRepository {
  getCursor: () => Promise<Cursor | null>
  setCursor: (cursor: Cursor) => Promise<void>
  // The audit log's own stream: only admins' pulls move it.
  getAuditCursor: () => Promise<Cursor | null>
  setAuditCursor: (cursor: Cursor) => Promise<void>
  // When the last full sync finished, for the status indicator.
  getLastSyncedAt: () => Promise<UtcTimestamp | null>
  setLastSyncedAt: (at: UtcTimestamp) => Promise<void>
}

// Device-level storage, shared by every shop signed in on the device.
export interface DeviceRepository {
  // Generated on first use, then the same forever. Sent on every operation.
  getDeviceId: () => Promise<Id>
  // The last bootstrap per user, so an offline start knows the shop and role,
  // with when it came from the server, for the offline window.
  saveBootstrap: (userId: Id, bootstrap: BootstrapResponse, onlineAt: UtcTimestamp) => Promise<void>
  getBootstrap: (userId: Id) => Promise<BootstrapResponse | undefined>
  getLastOnlineAt: (userId: Id) => Promise<UtcTimestamp | undefined>
  // The session of the user who last opened a shop here, so an offline start
  // can open it again when the backend cannot confirm the session. Cleared on
  // sign-out.
  saveLastSession: (session: AuthSession) => Promise<void>
  getLastSession: () => Promise<AuthSession | undefined>
  clearLastSession: () => Promise<void>
}
