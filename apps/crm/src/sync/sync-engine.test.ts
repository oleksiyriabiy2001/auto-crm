import type { Operation, Product, ShopSettings, StockMovement } from '@auto-crm/core'
import { cancelMovementId, GatewayError, shiftId } from '@auto-crm/core'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { LocalDatabase } from '@/data/local-database'
import {
  DexieAuditLogRepository,
  DexieCashRegisterRepository,
  DexieCategoryRepository,
  DexieOutboxRepository,
  DexieProductBarcodeRepository,
  DexieProductRepository,
  DexieReceiptRepository,
  DexieCashEntryRepository,
  DexieRefundRepository,
  DexieShiftRepository,
  DexieShopSettingsRepository,
  DexieStockMovementRepository,
  DexieSyncStateRepository,
  DexieTransactionRunner,
} from '@/data/repositories'

import { FAKE_TENANT, FAKE_USER, FakeGateway } from './fake-gateway'
import type { SyncProblem, SyncRepositories, SyncStatus } from './sync-engine'
import { SyncEngine } from './sync-engine'

const OTHER_USER = '0190a5d0-0000-7000-8000-0000000000a2'
const DEVICE = '0190a5d0-0000-7000-8000-0000000000d1'
const PRODUCT = '0190a5d0-0000-7000-8000-0000000000f1'

let idCounter = 0
const newId = (): string => `0190a5d0-0000-7000-8000-${String(++idCounter).padStart(12, '0')}`

const envelope = () => ({ id: newId(), clientTimestamp: '2026-11-22T10:00:00Z', deviceId: DEVICE })

const sale = (quantityDelta = -1): Operation => ({
  ...envelope(),
  type: 'stock.move',
  payload: {
    id: newId(),
    productId: PRODUCT,
    type: quantityDelta > 0 ? 'receive' : 'sale',
    quantityDelta,
    unitCostMinor: null,
    unitPriceMinor: 25_000,
    currency: 'UAH',
    note: null,
    occurredAt: '2026-11-22T10:00:00.000Z',
  },
})

const remoteMovement = (quantityDelta: number): StockMovement => ({
  id: newId(),
  tenantId: FAKE_TENANT,
  createdAt: '2026-11-22T10:00:00.000Z',
  updatedAt: '2026-11-22T10:00:00.000Z',
  deletedAt: null,
  version: 1,
  productId: PRODUCT,
  type: 'receive',
  quantityDelta,
  unitCostMinor: null,
  unitPriceMinor: null,
  currency: 'UAH',
  note: null,
  occurredAt: '2026-11-22T10:00:00.000Z',
  createdBy: OTHER_USER,
  deviceId: '0190a5d0-0000-7000-8000-0000000000d2',
  sourceType: null,
  sourceId: null,
})

// The server refuses a movement for a product it does not have.
const remoteProduct: Product = {
  id: PRODUCT,
  tenantId: FAKE_TENANT,
  createdAt: '2026-11-22T10:00:00.000Z',
  updatedAt: '2026-11-22T10:00:00.000Z',
  deletedAt: null,
  version: 1,
  sku: null,
  name: 'Фільтр масляний',
  description: null,
  categoryId: null,
  unit: 'pcs',
  costPriceMinor: null,
  salePriceMinor: 25_000,
  currency: 'UAH',
  minStock: null,
  locationNote: null,
  isActive: true,
}

// The settings row the server creates with the shop.
const remoteSettings: ShopSettings = {
  id: FAKE_TENANT,
  tenantId: FAKE_TENANT,
  createdAt: '2026-11-22T10:00:00.000Z',
  updatedAt: '2026-11-22T10:00:00.000Z',
  deletedAt: null,
  version: 1,
  displayName: 'Shop A',
  legalName: null,
  address: null,
  phone: null,
  email: null,
  taxId: null,
  iban: null,
  defaultMinStock: null,
  shiftsEnabled: false,
}

// Timers the test fires by hand: Vitest's fake timers would also freeze
// the in-memory IndexedDB.
class ManualTimers {
  private next = 0
  readonly scheduled = new Map<number, { callback: () => void, ms: number }>()

  set = (callback: () => void, ms: number): number => {
    this.scheduled.set(++this.next, { callback, ms })
    return this.next
  }

  clear = (handle: unknown): void => {
    this.scheduled.delete(handle as number)
  }

  // The delays currently waiting, e.g. [60000].
  delays(): number[] {
    return [...this.scheduled.values()].map((timer) => timer.ms)
  }
}

let db: LocalDatabase
let gateway: FakeGateway
let timers: ManualTimers
let repositories: SyncRepositories
let engine: SyncEngine
let reports: SyncProblem[]

const queue = async (operation: Operation, userId = FAKE_USER): Promise<void> => {
  await repositories.outbox.add({ operation, userId, status: 'pending' })
}

const outboxStatuses = async (): Promise<string[]> => (await db.outbox.toArray()).map((row) => row.status)

beforeEach(() => {
  db = new LocalDatabase(FAKE_TENANT, { indexedDB: new IDBFactory(), IDBKeyRange })
  gateway = new FakeGateway()
  timers = new ManualTimers()
  reports = []
  repositories = {
    categories: new DexieCategoryRepository(db),
    products: new DexieProductRepository(db),
    barcodes: new DexieProductBarcodeRepository(db),
    movements: new DexieStockMovementRepository(db),
    outbox: new DexieOutboxRepository(db),
    syncState: new DexieSyncStateRepository(db),
    auditLog: new DexieAuditLogRepository(db),
    shopSettings: new DexieShopSettingsRepository(db),
    cashRegisters: new DexieCashRegisterRepository(db),
    shifts: new DexieShiftRepository(db),
    receipts: new DexieReceiptRepository(db),
    refunds: new DexieRefundRepository(db),
    cashEntries: new DexieCashEntryRepository(db),
  }
  engine = new SyncEngine(gateway, repositories, new DexieTransactionRunner(db), FAKE_USER, {
    batchSize: 2,
    now: () => new Date('2026-11-22T12:00:00.000Z'),
    random: () => 1,
    setTimer: timers.set,
    clearTimer: timers.clear,
    report: (problem) => {
      reports.push(problem)
    },
  })
})

afterEach(() => {
  engine.stop()
  db.close()
})

describe('push', () => {
  beforeEach(() => {
    gateway.addRow(remoteProduct)
  })

  it('sends this user\'s changes in order, in batches, and never another user\'s', async () => {
    const [first, second, third] = [sale(), sale(), sale()]
    await queue(first)
    await queue(sale(), OTHER_USER)
    await queue(second)
    await queue(third)

    await engine.syncNow()

    expect(gateway.pushed.map((batch) => batch.map((op) => op.id))).toStrictEqual([
      [first.id, second.id],
      [third.id],
    ])
    expect(await repositories.outbox.listPending(OTHER_USER)).toHaveLength(1)
  })

  it('keeps confirmed changes until the pull brings their rows back', async () => {
    await queue(sale(-2))
    gateway.failNext('pull')

    await engine.syncNow()
    expect(await outboxStatuses()).toStrictEqual(['accepted'])
    expect(await repositories.movements.getQuantity(PRODUCT)).toBe(0)

    await engine.syncNow()
    expect(await outboxStatuses()).toStrictEqual([])
    expect(await repositories.movements.getQuantity(PRODUCT)).toBe(-2)
  })

  it('moves a refused change to "needs attention" and carries on', async () => {
    const refused = sale()
    await queue(refused)
    await queue(sale())
    gateway.decide = (op) => (op.id === refused.id ? { operationId: op.id, status: 'rejected', reason: 'forbidden' } : undefined)

    await engine.syncNow()

    expect(await repositories.outbox.listRejected(FAKE_USER)).toStrictEqual([
      { operation: refused, userId: FAKE_USER, status: 'rejected', reason: 'forbidden' },
    ])
    expect(engine.getStatus()).toMatchObject({ phase: 'idle', pendingCount: 0, rejectedCount: 1 })
  })

  it('keeps changes pending and stops when the shop is suspended', async () => {
    await queue(sale())
    gateway.decide = (op) => ({ operationId: op.id, status: 'rejected', reason: 'tenantSuspended' })

    await engine.syncNow()

    expect(await outboxStatuses()).toStrictEqual(['pending'])
    expect(engine.getStatus().phase).toBe('accessDenied')
    expect(timers.delays()).toStrictEqual([])
  })

  it('keeps unsent changes when the connection drops, and retries with backoff', async () => {
    await queue(sale())
    await queue(sale())
    await queue(sale())
    gateway.failNext('push')

    await engine.syncNow()
    expect(await outboxStatuses()).toStrictEqual(['pending', 'pending', 'pending'])
    expect(engine.getStatus()).toMatchObject({ phase: 'offline', pendingCount: 3 })
    expect(timers.delays()).toStrictEqual([1_000])

    gateway.failNext('push')
    await engine.syncNow()
    expect(timers.delays()).toStrictEqual([2_000])

    await engine.syncNow()
    expect(await outboxStatuses()).toStrictEqual([])
    expect(engine.getStatus()).toMatchObject({ phase: 'idle', pendingCount: 0 })
    expect(timers.delays()).toStrictEqual([60_000])
  })

  it('never applies a change twice when the server\'s answer is lost', async () => {
    await queue(sale(-3))
    gateway.failNext('push', new GatewayError('network'), true)

    await engine.syncNow()
    expect(await outboxStatuses()).toStrictEqual(['pending'])

    await engine.syncNow()
    expect(gateway.pushed).toHaveLength(2)
    expect(await outboxStatuses()).toStrictEqual([])
    expect(await repositories.movements.getQuantity(PRODUCT)).toBe(-3)
  })

  it('stops instead of looping when the server skips a result', async () => {
    await queue(sale())
    gateway.pushOperations = () => Promise.resolve({ results: [] })

    await engine.syncNow()

    expect(await outboxStatuses()).toStrictEqual(['pending'])
    expect(engine.getStatus().phase).toBe('error')
  })
})

describe('audit log', () => {
  const editPrice = (salePriceMinor: number): Operation => ({
    ...envelope(),
    type: 'product.update',
    baseVersion: 1,
    payload: { id: PRODUCT, changes: { salePriceMinor } },
  })

  // An engine for a user who may see the audit log, on the same database.
  const adminEngine = () => new SyncEngine(gateway, repositories, new DexieTransactionRunner(db), FAKE_USER, {
    now: () => new Date('2026-11-22T12:00:00.000Z'),
    random: () => 1,
    setTimer: timers.set,
    clearTimer: timers.clear,
    pullAuditLog: true,
  })

  beforeEach(() => {
    gateway.addRow(remoteProduct)
    gateway.bootstrapResponse.membership.role = 'admin'
  })

  it('pages the audit log into the local table by its own cursor', async () => {
    gateway.pageSize = 1
    await gateway.pushOperations({ operations: [editPrice(26_000), editPrice(27_000)] })
    const admin = adminEngine()

    await admin.syncNow()
    expect(gateway.pulledAuditCursors).toStrictEqual([null, '3'])
    expect((await repositories.auditLog.list()).map((entry) => entry.changes)).toStrictEqual(expect.arrayContaining([
      { salePriceMinor: { old: 25_000, new: 26_000 } },
      { salePriceMinor: { old: 26_000, new: 27_000 } },
    ]))
    expect(await repositories.syncState.getAuditCursor()).toBe('5')

    await admin.syncNow()
    expect(gateway.pulledAuditCursors.at(-1)).toBe('5')
    admin.stop()
  })

  it('never asks for the audit log for a user who may not see it', async () => {
    await gateway.pushOperations({ operations: [editPrice(26_000)] })
    await engine.syncNow()
    expect(gateway.pulledAuditCursors).toStrictEqual([])
    expect(await repositories.auditLog.list()).toStrictEqual([])
  })

  it('on a shared device, a staff member\'s sync does not make the admin miss entries', async () => {
    await gateway.pushOperations({ operations: [editPrice(26_000)] })
    gateway.addRow(remoteMovement(1))
    // Staff sync first, moving the shop's cursor past the audit entry (3).
    await engine.syncNow()
    expect(await repositories.syncState.getCursor()).toBe('4')

    const admin = adminEngine()
    await admin.syncNow()
    expect(await repositories.auditLog.list()).toHaveLength(1)
    admin.stop()
  })
})

describe('pull', () => {
  it('pages through every change and remembers where it stopped', async () => {
    gateway.pageSize = 2
    for (const delta of [1, 2, 3, 4, 5]) gateway.addRow(remoteMovement(delta))

    await engine.syncNow()

    expect(gateway.pulledCursors).toStrictEqual([null, '2', '4'])
    expect(await repositories.movements.getQuantity(PRODUCT)).toBe(15)
    expect(await repositories.syncState.getCursor()).toBe('5')

    gateway.addRow(remoteMovement(10))
    await engine.syncNow()
    expect(gateway.pulledCursors.at(-1)).toBe('5')
    expect(await repositories.movements.getQuantity(PRODUCT)).toBe(25)
  })

  it('resumes from the last saved page after a failure', async () => {
    gateway.pageSize = 2
    for (const delta of [1, 2, 3]) gateway.addRow(remoteMovement(delta))
    const pull = gateway.pullChanges.bind(gateway)
    let calls = 0
    gateway.pullChanges = (request) => (++calls === 2 ? Promise.reject(new GatewayError('network')) : pull(request))

    await engine.syncNow()
    expect(await repositories.syncState.getCursor()).toBe('2')
    expect(await repositories.movements.getQuantity(PRODUCT)).toBe(3)
    expect(await repositories.syncState.getLastSyncedAt()).toBeNull()

    await engine.syncNow()
    expect(gateway.pulledCursors.at(-1)).toBe('2')
    expect(await repositories.movements.getQuantity(PRODUCT)).toBe(6)
  })

  it('counts the device\'s own movement once when it comes back', async () => {
    gateway.addRow(remoteProduct)
    await queue(sale(-1))
    gateway.addRow(remoteMovement(5))

    await engine.syncNow()
    await engine.syncNow()

    expect(await repositories.movements.getQuantity(PRODUCT)).toBe(4)
    expect(await repositories.movements.listByProduct(PRODUCT)).toHaveLength(2)
  })

  it('records when the last full sync finished', async () => {
    await engine.syncNow()
    expect(engine.getStatus().lastSyncedAt).toBe('2026-11-22T12:00:00.000Z')
  })
})

describe('shop settings', () => {
  const editSettings = (changes: Partial<ShopSettings>): Operation => ({
    ...envelope(),
    type: 'settings.update',
    baseVersion: 1,
    payload: { id: FAKE_TENANT, changes },
  })

  beforeEach(() => {
    gateway.addRow(remoteSettings)
  })

  it('stores the shop\'s settings row from a pull', async () => {
    await engine.syncNow()
    expect(await repositories.shopSettings.get()).toStrictEqual(remoteSettings)
  })

  it('pushes an edit made offline and keeps the server\'s row once it comes back', async () => {
    await engine.syncNow()
    await queue(editSettings({ phone: '+380 44 000 00 00', defaultMinStock: 2 }))

    await engine.syncNow()

    expect(await repositories.shopSettings.get()).toMatchObject({ phone: '+380 44 000 00 00', defaultMinStock: 2, version: 2 })
    expect(await outboxStatuses()).toStrictEqual([])
  })

  it('brings an admin the audit entry of a settings edit', async () => {
    gateway.bootstrapResponse.membership.role = 'admin'
    await gateway.pushOperations({ operations: [editSettings({ legalName: 'ФОП Тест' })] })
    const admin = new SyncEngine(gateway, repositories, new DexieTransactionRunner(db), FAKE_USER, {
      setTimer: timers.set,
      clearTimer: timers.clear,
      pullAuditLog: true,
    })

    await admin.syncNow()
    expect(await repositories.auditLog.list()).toMatchObject([{
      entity: 'shop_settings',
      entityId: FAKE_TENANT,
      changes: { legalName: { old: null, new: 'ФОП Тест' } },
    }])
    admin.stop()
  })
})

describe('cash registers and shifts', () => {
  const REGISTER = '0190a5d0-0000-7000-8000-0000000000e1'
  const DAY = '2026-11-22'
  const SHIFT = shiftId(REGISTER, DAY)

  const addRegister: Operation = { ...envelope(), type: 'register.create', payload: { id: REGISTER, name: 'Каса 1' } }
  const openShift = (openingCashMinor: number): Operation => ({
    ...envelope(),
    type: 'shift.open',
    payload: { id: SHIFT, registerId: REGISTER, day: DAY, openingCashMinor, currency: 'UAH', openedAt: '2026-11-22T06:00:00.000Z' },
  })
  const receipt = (id = newId()): Operation => ({
    ...envelope(),
    type: 'receipt.create',
    payload: {
      id,
      shiftId: SHIFT,
      payments: { cashMinor: 25_000, cardMinor: 0, transferMinor: 0 },
      discountMinor: 0,
      currency: 'UAH',
      occurredAt: '2026-11-22T10:00:00.000Z',
      lines: [{ id: newId(), productId: PRODUCT, quantityDelta: -1, unitPriceMinor: 25_000, unitCostMinor: null }],
    },
  })

  // Another device of the same shop, on its own database, talking to the
  // same server.
  const otherDevice = () => {
    const otherDb = new LocalDatabase(FAKE_TENANT, { indexedDB: new IDBFactory(), IDBKeyRange })
    const otherRepositories: SyncRepositories = {
      categories: new DexieCategoryRepository(otherDb),
      products: new DexieProductRepository(otherDb),
      barcodes: new DexieProductBarcodeRepository(otherDb),
      movements: new DexieStockMovementRepository(otherDb),
      outbox: new DexieOutboxRepository(otherDb),
      syncState: new DexieSyncStateRepository(otherDb),
      auditLog: new DexieAuditLogRepository(otherDb),
      shopSettings: new DexieShopSettingsRepository(otherDb),
      cashRegisters: new DexieCashRegisterRepository(otherDb),
      shifts: new DexieShiftRepository(otherDb),
      receipts: new DexieReceiptRepository(otherDb),
      refunds: new DexieRefundRepository(otherDb),
      cashEntries: new DexieCashEntryRepository(otherDb),
    }
    const otherEngine = new SyncEngine(gateway, otherRepositories, new DexieTransactionRunner(otherDb), FAKE_USER, {
      setTimer: timers.set,
      clearTimer: timers.clear,
    })
    return { db: otherDb, repositories: otherRepositories, engine: otherEngine }
  }

  beforeEach(async () => {
    gateway.addRow(remoteProduct)
    await gateway.pushOperations({ operations: [addRegister] })
  })

  it('stores the registers, shifts and receipts a pull brings, and the receipts\' lines in the ledger', async () => {
    const sold = receipt()
    if (sold.type === 'receipt.create') sold.payload.discountMinor = 5_000
    await gateway.pushOperations({ operations: [openShift(50_000), sold] })

    await engine.syncNow()

    expect(await repositories.cashRegisters.list()).toMatchObject([{ id: REGISTER, name: 'Каса 1' }])
    expect(await repositories.shifts.list()).toMatchObject([{ id: SHIFT, openingCashMinor: 50_000 }])
    expect(await repositories.receipts.list()).toMatchObject([{ id: sold.payload.id, shiftId: SHIFT, discountMinor: 5_000 }])
    expect(await repositories.movements.listByProduct(PRODUCT)).toMatchObject([{ type: 'sale', sourceType: 'receipt', sourceId: sold.payload.id }])
    expect(await repositories.movements.getQuantity(PRODUCT)).toBe(-1)
  })

  it('stores a refund a pull brings, its line a return in the ledger', async () => {
    const refund: Operation = {
      ...envelope(),
      type: 'refund.create',
      payload: {
        id: newId(),
        shiftId: SHIFT,
        payments: { cashMinor: 20_000, cardMinor: 0, transferMinor: 0 },
        currency: 'UAH',
        occurredAt: '2026-11-22T11:00:00.000Z',
        lines: [{ id: newId(), productId: PRODUCT, quantityDelta: 2, unitPriceMinor: 25_000, unitCostMinor: null }],
      },
    }
    await gateway.pushOperations({ operations: [openShift(0), refund] })

    await engine.syncNow()

    expect(await repositories.refunds.list()).toMatchObject([{ id: refund.payload.id, payments: { cashMinor: 20_000 } }])
    expect(await repositories.movements.listByProduct(PRODUCT)).toMatchObject([{ type: 'return', sourceType: 'refund' }])
    expect(await repositories.movements.getQuantity(PRODUCT)).toBe(2)
  })

  it('two devices that open the shift offline end up in one shift, the first opening\'s cash kept', async () => {
    const other = otherDevice()
    await queue(openShift(50_000))
    await other.repositories.outbox.add({ operation: openShift(30_000), userId: FAKE_USER, status: 'pending' })

    await engine.syncNow()
    await other.engine.syncNow()
    await engine.syncNow()

    for (const device of [repositories, other.repositories]) {
      expect(await device.shifts.list()).toMatchObject([{ id: SHIFT, openingCashMinor: 50_000 }])
      expect(await device.outbox.listUnconfirmed(FAKE_USER)).toStrictEqual([])
    }
    other.engine.stop()
    other.db.close()
  })

  it('stores cash entries a pull brings', async () => {
    const entry: Operation = {
      ...envelope(),
      type: 'cashEntry.create',
      payload: { id: newId(), shiftId: SHIFT, kind: 'out', amountMinor: 5_000, note: 'Постачальнику', currency: 'UAH', occurredAt: '2026-11-22T11:00:00.000Z' },
    }
    await gateway.pushOperations({ operations: [openShift(0), entry] })

    await engine.syncNow()

    expect(await repositories.cashEntries.list()).toMatchObject([{ id: entry.payload.id, kind: 'out', amountMinor: 5_000 }])
  })

  it('two admins who cancel a receipt offline bring its goods back once', async () => {
    const sold = receipt()
    if (sold.type !== 'receipt.create') throw new Error('not a receipt')
    const [line] = sold.payload.lines
    if (!line) throw new Error('no line')
    await gateway.pushOperations({ operations: [openShift(0), sold] })
    const other = otherDevice()
    await engine.syncNow()
    await other.engine.syncNow()
    const cancel = (): Operation => ({
      ...envelope(),
      type: 'receipt.cancel',
      payload: {
        id: sold.payload.id,
        cancelledAt: '2026-11-22T15:00:00.000Z',
        occurredAt: sold.payload.occurredAt,
        currency: 'UAH',
        lines: [{ ...line, id: cancelMovementId(line.id), saleMovementId: line.id, quantityDelta: 1 }],
      },
    })
    await queue(cancel())
    await other.repositories.outbox.add({ operation: cancel(), userId: FAKE_USER, status: 'pending' })

    await engine.syncNow()
    await other.engine.syncNow()
    await engine.syncNow()

    for (const device of [repositories, other.repositories]) {
      expect(await device.movements.getQuantity(PRODUCT)).toBe(0)
      expect(await device.movements.listByProduct(PRODUCT)).toMatchObject([{ type: 'sale' }, { type: 'cancel', id: cancelMovementId(line.id) }])
      expect(await device.receipts.list()).toMatchObject([{ id: sold.payload.id, cancelledAt: '2026-11-22T15:00:00.000Z' }])
      expect(await device.outbox.listUnconfirmed(FAKE_USER)).toStrictEqual([])
    }
    other.engine.stop()
    other.db.close()
  })

  it('counts a receipt sold on this device once when its lines come back', async () => {
    await queue(openShift(0))
    await queue(receipt())

    await engine.syncNow()
    await engine.syncNow()

    expect(await repositories.movements.getQuantity(PRODUCT)).toBe(-1)
    expect(await repositories.movements.listByProduct(PRODUCT)).toHaveLength(1)
    expect(await outboxStatuses()).toStrictEqual([])
  })
})

describe('scheduling', () => {
  it('runs one cycle at a time and follows up on a request made during it', async () => {
    const first = engine.syncNow()
    engine.requestSync()
    await engine.syncNow()
    await first

    expect(gateway.pulledCursors).toHaveLength(1)
    expect(timers.delays()).toStrictEqual([0])
  })

  it('syncs soon after a local write, without pushing the poll timer later', async () => {
    await engine.syncNow()
    expect(timers.delays()).toStrictEqual([60_000])

    engine.requestSync()
    expect(timers.delays()).toStrictEqual([500])
  })

  it('caps the backoff at five minutes', async () => {
    for (let attempt = 0; attempt < 12; attempt++) {
      gateway.failNext('pull')
      await engine.syncNow()
    }
    expect(timers.delays()).toStrictEqual([300_000])
  })

  it('forgets the backoff when the device comes back online', async () => {
    gateway.failNext('pull')
    gateway.failNext('pull')
    await engine.syncNow()
    await engine.syncNow()
    expect(timers.delays()).toStrictEqual([2_000])

    await engine.notifyOnline()
    expect(engine.getStatus().phase).toBe('idle')
    expect(timers.delays()).toStrictEqual([60_000])
  })

  it.each([
    ['sessionExpired', 'signInRequired'],
    ['accessDenied', 'accessDenied'],
  ] as const)('stops on %s until started again', async (code, phase) => {
    gateway.failNext('pull', new GatewayError(code))

    await engine.syncNow()
    expect(engine.getStatus().phase).toBe(phase)
    expect(timers.delays()).toStrictEqual([])

    engine.requestSync()
    expect(timers.delays()).toStrictEqual([])

    await engine.start()
    expect(engine.getStatus().phase).toBe('idle')
  })

  it('tells subscribers about every change of status', async () => {
    const seen: SyncStatus['phase'][] = []
    const unsubscribe = engine.subscribe((status) => seen.push(status.phase))
    await queue(sale())

    await engine.syncNow()
    unsubscribe()
    await engine.syncNow()

    expect(seen).toStrictEqual(['syncing', 'idle', 'idle'])
  })
})

describe('reporting', () => {
  beforeEach(() => {
    gateway.addRow(remoteProduct)
  })

  it('reports a server error once while it keeps failing, and again after a success', async () => {
    const error = new GatewayError('unknown')
    gateway.failNext('pull')
    gateway.failNext('pull', error)
    gateway.failNext('pull', error)

    await engine.syncNow()
    await engine.syncNow()
    await engine.syncNow()
    expect(reports).toStrictEqual([{ kind: 'syncFailed', error }])

    await engine.syncNow()
    gateway.failNext('pull', error)
    await engine.syncNow()
    expect(reports).toHaveLength(2)
  })

  it.each(['network', 'sessionExpired', 'accessDenied'] as const)('does not report %s', async (code) => {
    gateway.failNext('pull', new GatewayError(code))

    await engine.syncNow()

    expect(reports).toStrictEqual([])
  })

  it('reports a refused change by its type and reason only', async () => {
    const refused = sale()
    await queue(refused)
    gateway.decide = (op) => (op.id === refused.id ? { operationId: op.id, status: 'rejected', reason: 'forbidden' } : undefined)

    await engine.syncNow()

    expect(reports).toStrictEqual([{ kind: 'rejected', operationType: 'stock.move', reason: 'forbidden' }])
  })

  it('does not report changes held back by a suspended shop', async () => {
    await queue(sale())
    gateway.decide = (op) => ({ operationId: op.id, status: 'rejected', reason: 'tenantSuspended' })

    await engine.syncNow()

    expect(reports).toStrictEqual([])
  })
})
