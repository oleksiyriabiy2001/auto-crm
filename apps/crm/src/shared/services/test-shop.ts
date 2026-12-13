import type { AuditLogEntry, CashRegister, Category, Id, Operation, Product, ProductBarcode, Receipt, Role, Shift, ShopSettings, StockMovement } from '@auto-crm/core'
import { shiftId } from '@auto-crm/core'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'

import { LocalDatabase } from '@/data/local-database'
import {
  DexieAuditLogRepository,
  DexieCashEntryRepository,
  DexieCashRegisterRepository,
  DexieCategoryRepository,
  DexieOutboxRepository,
  DexieProductBarcodeRepository,
  DexieProductRepository,
  DexieReceiptRepository,
  DexieRefundRepository,
  DexieShiftRepository,
  DexieShopSettingsRepository,
  DexieStockMovementRepository,
  DexieSyncStateRepository,
  DexieTransactionRunner,
} from '@/data/repositories'
import type { ShopContext } from '@/sync/sync.service'

import { ShopAccess } from './shop-access'

// A shop on an in-memory IndexedDB for service tests. Server rows are seeded
// straight into the local tables, as a pull would write them. Test files
// importing this must `vi.mock('@/gateway')`.

export const TEST_TENANT = '0190a5d0-0000-7000-8000-00000000000a'
export const TEST_USER = '0190a5d0-0000-7000-8000-0000000000a1'
export const TEST_DEVICE = '0190a5d0-0000-7000-8000-0000000000d1'
export const TEST_NOW = '2026-11-22T10:00:00.000Z'
const SERVER_TIME = '2026-11-20T09:00:00.000Z'

// Readable fixed ids for seeded rows: `testId(1)` → ...000000000001.
export const testId = (n: number): Id => `0190a5d0-0000-7000-8000-${String(n).padStart(12, '0')}`

const synced = (id: Id) => ({
  id,
  tenantId: TEST_TENANT,
  createdAt: SERVER_TIME,
  updatedAt: SERVER_TIME,
  deletedAt: null,
  version: 2,
})

export const serverCategory = (id: Id, fields: Partial<Category> = {}): Category => ({
  ...synced(id),
  name: 'Фільтри',
  parentId: null,
  ...fields,
})

export const serverProduct = (id: Id, fields: Partial<Product> = {}): Product => ({
  ...synced(id),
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
  ...fields,
})

export const serverBarcode = (id: Id, productId: Id, barcode: string, fields: Partial<ProductBarcode> = {}): ProductBarcode => ({
  ...synced(id),
  productId,
  barcode,
  symbology: 'ean13',
  ...fields,
})

export const serverMovement = (id: Id, productId: Id, quantityDelta: number): StockMovement => ({
  ...synced(id),
  productId,
  type: quantityDelta > 0 ? 'receive' : 'sale',
  quantityDelta,
  unitCostMinor: 15_000,
  unitPriceMinor: 25_000,
  currency: 'UAH',
  note: null,
  occurredAt: SERVER_TIME,
  createdBy: TEST_USER,
  deviceId: TEST_DEVICE,
  sourceType: null,
  sourceId: null,
})

// The settings row the server creates with the shop.
export const serverSettings = (fields: Partial<ShopSettings> = {}): ShopSettings => ({
  ...synced(TEST_TENANT),
  displayName: 'Автозапчастини',
  legalName: null,
  address: null,
  phone: null,
  email: null,
  taxId: null,
  iban: null,
  defaultMinStock: null,
  shiftsEnabled: false,
  ...fields,
})

export const serverRegister = (id: Id, fields: Partial<CashRegister> = {}): CashRegister => ({
  ...synced(id),
  name: 'Каса 1',
  ...fields,
})

// A register's shift on TEST_NOW's day, open unless told otherwise.
export const serverShift = (registerId: Id, fields: Partial<Shift> = {}): Shift => ({
  ...synced(shiftId(registerId, '2026-11-22')),
  registerId,
  day: '2026-11-22',
  openedAt: '2026-11-22T06:00:00.000Z',
  openedBy: TEST_USER,
  openingCashMinor: 50_000,
  currency: 'UAH',
  closedAt: null,
  closedBy: null,
  closingCashMinor: null,
  ...fields,
})

// A receipt in the register's shift, paid in cash. Its lines are sale
// movements: serverMovement with `type: 'sale'`, `sourceType: 'receipt'` and
// `sourceId` the receipt.
export const serverReceipt = (id: Id, registerId: Id, fields: Partial<Receipt> = {}): Receipt => ({
  ...synced(id),
  shiftId: shiftId(registerId, '2026-11-22'),
  payments: { cashMinor: 50_000, cardMinor: 0, transferMinor: 0 },
  discountMinor: 0,
  currency: 'UAH',
  occurredAt: '2026-11-22T09:00:00.000Z',
  createdBy: TEST_USER,
  cancelledAt: null,
  cancelledBy: null,
  ...fields,
})

export interface TestShop {
  db: LocalDatabase
  context: ShopContext
  access: ShopAccess
  syncRequests: () => number
  signOut: () => void
  // The user's unconfirmed operations, in push order.
  outbox: () => Promise<Operation[]>
  seed: (rows: {
    categories?: Category[]
    products?: Product[]
    barcodes?: ProductBarcode[]
    movements?: StockMovement[]
    auditLog?: AuditLogEntry[]
    settings?: ShopSettings
    registers?: CashRegister[]
    shifts?: Shift[]
    receipts?: Receipt[]
  }) => Promise<void>
}

export const createTestShop = (role: Role = 'admin'): TestShop => {
  const db = new LocalDatabase(TEST_TENANT, { indexedDB: new IDBFactory(), IDBKeyRange })
  const context: ShopContext = {
    tenantId: TEST_TENANT,
    userId: TEST_USER,
    role,
    deviceId: TEST_DEVICE,
    repositories: {
      categories: new DexieCategoryRepository(db),
      products: new DexieProductRepository(db),
      barcodes: new DexieProductBarcodeRepository(db),
      movements: new DexieStockMovementRepository(db),
      outbox: new DexieOutboxRepository(db),
      auditLog: new DexieAuditLogRepository(db),
      shopSettings: new DexieShopSettingsRepository(db),
      cashRegisters: new DexieCashRegisterRepository(db),
      shifts: new DexieShiftRepository(db),
      receipts: new DexieReceiptRepository(db),
      refunds: new DexieRefundRepository(db),
      cashEntries: new DexieCashEntryRepository(db),
      syncState: new DexieSyncStateRepository(db),
    },
    transactions: new DexieTransactionRunner(db),
  }
  let open = true
  let syncRequests = 0
  // Generated ids start far above the ones tests seed.
  let nextId = 900_000
  const access = new ShopAccess({
    getContext: () => (open ? context : null),
    requestSync: () => {
      syncRequests += 1
    },
    newId: () => testId(nextId++),
    now: () => new Date(TEST_NOW),
  })

  return {
    db,
    context,
    access,
    syncRequests: () => syncRequests,
    signOut: () => {
      open = false
    },
    outbox: async () => (await context.repositories.outbox.listUnconfirmed(TEST_USER)).map((entry) => entry.operation),
    seed: async ({ categories = [], products = [], barcodes = [], movements = [], auditLog = [], settings, registers = [], shifts = [], receipts = [] }) => {
      const { repositories } = context
      for (const row of categories) await repositories.categories.put(row)
      for (const row of products) await repositories.products.put(row)
      for (const row of barcodes) await repositories.barcodes.put(row)
      for (const row of movements) await repositories.movements.add(row)
      for (const row of auditLog) await repositories.auditLog.put(row)
      if (settings) await repositories.shopSettings.put(settings)
      for (const row of registers) await repositories.cashRegisters.put(row)
      for (const row of shifts) await repositories.shifts.put(row)
      for (const row of receipts) await repositories.receipts.put(row)
    },
  }
}
