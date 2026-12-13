import type {
  AuditLogEntry,
  AuditLogPullResponse,
  BootstrapResponse,
  CashEntry,
  CashRegister,
  Category,
  FieldChange,
  Operation,
  Product,
  ProductBarcode,
  PullResponse,
  PushResult,
  Receipt,
  Refund,
  RemoteGateway,
  Shift,
  ShopSettings,
  StockMovement,
} from '@auto-crm/core'
import { can, cancelMovementId, GatewayError } from '@auto-crm/core'

// An in-memory backend for sync tests. It applies every operation type the
// way the real server does (new rows at version 1, each change bumps the
// version and the row's sequence number, edits of a missing row are rejected
// as notFound), dedupes on the operation id, and can fail on cue. Like the
// server it audits product edits, deletes, restores, adjustments and settings
// edits, and
// serves them from a separate stream (pullAuditLog) to roles that may see them. It does not check roles on
// push or uniqueness: use `decide` for those rejections.

export const FAKE_TENANT = '0190a5d0-0000-7000-8000-00000000000a'
export const FAKE_USER = '0190a5d0-0000-7000-8000-0000000000a1'
const AT = '2026-11-22T10:00:00.000000Z'

interface Tables {
  categories: Category
  products: Product
  productBarcodes: ProductBarcode
  stockMovements: StockMovement
  shopSettings: ShopSettings
  cashRegisters: CashRegister
  shifts: Shift
  receipts: Receipt
  refunds: Refund
  cashEntries: CashEntry
  auditLog: AuditLogEntry
}
type Kind = keyof Tables
// Tables with versions; audit entries never change.
type SyncedKind = Exclude<Kind, 'auditLog'>
type Method = 'push' | 'pull' | 'pullAuditLog'
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
type ServerRow = { [K in Kind]: { seq: number, kind: K, row: Tables[K] } }[Kind]

// The fields an edit really changed, old and new, as the server audits them;
// undefined when it changed none.
const changedFields = <T extends object>(before: T, changes: Partial<T>): Record<string, FieldChange> | undefined => {
  const fields = Object.entries(changes).flatMap(([field, value]) => {
    const old: unknown = before[field as keyof T]
    return old === value ? [] : [[field, { old, new: value }] as const]
  })
  return fields.length > 0 ? Object.fromEntries(fields) : undefined
}

export class FakeGateway implements RemoteGateway {
  readonly pushed: Operation[][] = []
  readonly pulledCursors: (string | null)[] = []
  readonly pulledAuditCursors: (string | null)[] = []
  pageSize = 1000
  // Decides a result other than "accepted" for an operation.
  decide: (operation: Operation) => PushResult | undefined = () => undefined
  private readonly applied = new Set<string>()
  // The current version of each row, keyed `kind:id`, in sequence order.
  private readonly rows = new Map<string, ServerRow>()
  private seq = 0
  private readonly failures: { method: Method, error: Error, afterApplying: boolean }[] = []

  auth: RemoteGateway['auth'] = {
    signIn: () => Promise.reject(new Error('not used')),
    signOut: () => Promise.resolve(),
    getSession: () => Promise.resolve(null),
    requestPasswordReset: () => Promise.resolve(),
    updatePassword: () => Promise.resolve(),
  }

  bootstrapResponse: BootstrapResponse = {
    tenant: { id: FAKE_TENANT, name: 'Shop A', status: 'active' },
    profile: { id: FAKE_USER, displayName: 'Staff' },
    membership: { id: '0190a5d0-0000-7000-8000-0000000000b1', tenantId: FAKE_TENANT, userId: FAKE_USER, role: 'staff', isActive: true },
    members: [{ userId: FAKE_USER, displayName: 'Staff' }],
  }

  bootstrap(): Promise<BootstrapResponse> {
    return Promise.resolve(this.bootstrapResponse)
  }

  // The next call to `method` fails with `error`. With `afterApplying`, a push
  // is applied first and only the response is lost.
  failNext(method: Method, error: Error = new GatewayError('network'), afterApplying = false): void {
    this.failures.push({ method, error, afterApplying })
  }

  // A change made on another device, or the settings row the server creates
  // with a shop.
  addRow(row: Product | StockMovement | ShopSettings): void {
    if ('quantityDelta' in row) this.save('stockMovements', row)
    else if ('displayName' in row) this.save('shopSettings', row)
    else this.save('products', row)
  }

  pushOperations({ operations }: { operations: Operation[] }): Promise<{ results: PushResult[] }> {
    this.pushed.push(operations)
    const failure = this.takeFailure('push')
    if (failure && !failure.afterApplying) return Promise.reject(failure.error)

    const results = operations.map((operation) => this.apply(operation))
    return failure ? Promise.reject(failure.error) : Promise.resolve({ results })
  }

  pullChanges({ cursor }: { cursor: string | null }): Promise<PullResponse> {
    this.pulledCursors.push(cursor)
    const failure = this.takeFailure('pull')
    if (failure) return Promise.reject(failure.error)

    const { page, cursor: next, hasMore } = this.page(cursor, (row) => row.kind !== 'auditLog')
    const of = <K extends Kind>(kind: K): Tables[K][] =>
      page.flatMap((row) => (row.kind === kind ? [row.row as Tables[K]] : []))
    return Promise.resolve({
      changes: {
        categories: of('categories'),
        products: of('products'),
        productBarcodes: of('productBarcodes'),
        stockMovements: of('stockMovements'),
        shopSettings: of('shopSettings'),
        cashRegisters: of('cashRegisters'),
        shifts: of('shifts'),
        receipts: of('receipts'),
        refunds: of('refunds'),
        cashEntries: of('cashEntries'),
      },
      cursor: next,
      hasMore,
    })
  }

  pullAuditLog({ cursor }: { cursor: string | null }): Promise<AuditLogPullResponse> {
    this.pulledAuditCursors.push(cursor)
    const failure = this.takeFailure('pullAuditLog')
    if (failure) return Promise.reject(failure.error)

    if (!can(this.bootstrapResponse.membership.role, 'viewReports')) {
      return Promise.resolve({ entries: [], cursor: cursor ?? '0', hasMore: false })
    }
    const { page, cursor: next, hasMore } = this.page(cursor, (row) => row.kind === 'auditLog')
    return Promise.resolve({ entries: page.map((row) => row.row as AuditLogEntry), cursor: next, hasMore })
  }

  // The rows after `cursor` that `include` picks, one page of them.
  private page(cursor: string | null, include: (row: ServerRow) => boolean) {
    const after = Number(cursor ?? 0)
    const newer = [...this.rows.values()].filter((row) => row.seq > after && include(row))
    const page = newer.slice(0, this.pageSize)
    return { page, cursor: String(page.at(-1)?.seq ?? after), hasMore: newer.length > page.length }
  }

  private apply(operation: Operation): PushResult {
    if (this.applied.has(operation.id)) return { operationId: operation.id, status: 'duplicate' }
    const decided = this.decide(operation)
    if (decided) return decided

    // Like the server, a rejected operation is not recorded, so it can be
    // pushed again under the same id.
    const applied = this.applyChange(operation)
    if (!applied) return { operationId: operation.id, status: 'rejected', reason: 'notFound' }
    this.applied.add(operation.id)
    return { operationId: operation.id, status: 'accepted' }
  }

  // Returns false when the row the operation needs does not exist.
  private applyChange(operation: Operation): boolean {
    const created = (id: string) => ({ id, tenantId: FAKE_TENANT, createdAt: AT, updatedAt: AT, deletedAt: null, version: 1 })
    switch (operation.type) {
      case 'category.create':
        this.save('categories', { ...created(operation.payload.id), ...operation.payload })
        return true
      case 'category.update':
        return this.change('categories', operation.payload.id, operation.payload.changes)
      case 'category.delete':
        return this.change('categories', operation.payload.id, { deletedAt: AT })
      case 'category.restore':
        return this.change('categories', operation.payload.id, { deletedAt: null })
      case 'product.create': {
        const { barcodes, ...fields } = operation.payload
        this.save('products', { ...created(fields.id), ...fields })
        for (const barcode of barcodes) {
          this.save('productBarcodes', { ...created(barcode.id), productId: fields.id, ...barcode })
        }
        return true
      }
      case 'product.update':
        return this.changeProduct('update', operation.payload.id, operation.payload.changes)
      case 'product.delete':
        return this.changeProduct('delete', operation.payload.id, { deletedAt: AT })
      case 'product.restore':
        return this.changeProduct('restore', operation.payload.id, { deletedAt: null })
      case 'barcode.add':
        if (!this.get('products', operation.payload.productId)) return false
        this.save('productBarcodes', { ...created(operation.payload.id), ...operation.payload })
        return true
      case 'barcode.remove':
        return this.change('productBarcodes', operation.payload.id, { deletedAt: AT })
      case 'stock.move': {
        const { payload } = operation
        if (!this.get('products', payload.productId)) return false
        this.save('stockMovements', {
          ...created(payload.id),
          ...payload,
          createdBy: FAKE_USER,
          deviceId: operation.deviceId,
          sourceType: null,
          sourceId: null,
        })
        if (payload.type === 'adjustment' && payload.note !== null) {
          this.audit({
            entity: 'stock_movement',
            entityId: payload.id,
            action: 'adjustment',
            changes: { productId: payload.productId, quantityDelta: payload.quantityDelta, note: payload.note },
          })
        }
        return true
      }
      case 'settings.update': {
        const { id, changes } = operation.payload
        const before = this.get('shopSettings', id)
        if (!before || !this.change('shopSettings', id, changes)) return false
        const fields = changedFields(before, changes)
        if (fields) this.audit({ entity: 'shop_settings', entityId: id, action: 'update', changes: fields })
        return true
      }
      case 'register.create':
        this.save('cashRegisters', { ...created(operation.payload.id), ...operation.payload })
        return true
      case 'register.update':
        return this.change('cashRegisters', operation.payload.id, operation.payload.changes)
      case 'register.delete':
        return this.change('cashRegisters', operation.payload.id, { deletedAt: AT })
      case 'shift.open': {
        // Opening an open shift joins it: the first opening stays.
        const { payload } = operation
        if (!this.get('cashRegisters', payload.registerId)) return false
        if (!this.get('shifts', payload.id)) {
          this.save('shifts', { ...created(payload.id), ...payload, openedBy: FAKE_USER, closedAt: null, closedBy: null, closingCashMinor: null })
        }
        return true
      }
      case 'shift.close': {
        // Closing a closed shift changes nothing.
        const { id, closingCashMinor, closedAt } = operation.payload
        const shift = this.get('shifts', id)
        if (!shift) return false
        if (shift.closedAt === null) this.change('shifts', id, { closingCashMinor, closedAt, closedBy: FAKE_USER })
        return true
      }
      case 'receipt.create': {
        const { lines, ...receipt } = operation.payload
        if (!this.get('shifts', receipt.shiftId) || lines.some((line) => !this.get('products', line.productId))) return false
        this.save('receipts', { ...created(receipt.id), ...receipt, createdBy: FAKE_USER, cancelledAt: null, cancelledBy: null })
        for (const { id, ...line } of lines) {
          this.save('stockMovements', {
            ...created(id),
            ...line,
            type: 'sale',
            currency: receipt.currency,
            note: null,
            occurredAt: receipt.occurredAt,
            createdBy: FAKE_USER,
            deviceId: operation.deviceId,
            sourceType: 'receipt',
            sourceId: receipt.id,
          })
        }
        return true
      }
      case 'refund.create': {
        const { lines, ...refund } = operation.payload
        if (!this.get('shifts', refund.shiftId) || lines.some((line) => !this.get('products', line.productId))) return false
        this.save('refunds', { ...created(refund.id), ...refund, createdBy: FAKE_USER })
        for (const { id, ...line } of lines) {
          this.save('stockMovements', {
            ...created(id),
            ...line,
            type: 'return',
            currency: refund.currency,
            note: null,
            occurredAt: refund.occurredAt,
            createdBy: FAKE_USER,
            deviceId: operation.deviceId,
            sourceType: 'refund',
            sourceId: refund.id,
          })
        }
        return true
      }
      case 'shift.correct': {
        // The counted cash only once someone counted it; the old values go
        // to the audit log, like the server's trigger.
        const { id, openingCashMinor, closingCashMinor } = operation.payload
        const shift = this.get('shifts', id)
        const counted = shift?.closingCashMinor ?? null
        if (!shift || (closingCashMinor !== undefined && counted === null)) return false
        const changes: { openingCashMinor?: { old: number, new: number }, closingCashMinor?: { old: number, new: number } } = {}
        if (openingCashMinor !== undefined && openingCashMinor !== shift.openingCashMinor) {
          changes.openingCashMinor = { old: shift.openingCashMinor, new: openingCashMinor }
        }
        if (closingCashMinor !== undefined && counted !== null && closingCashMinor !== counted) {
          changes.closingCashMinor = { old: counted, new: closingCashMinor }
        }
        this.change('shifts', id, { openingCashMinor: openingCashMinor ?? shift.openingCashMinor, closingCashMinor: closingCashMinor ?? counted })
        if (Object.keys(changes).length > 0) this.audit({ entity: 'shift', entityId: id, action: 'correct', changes })
        return true
      }
      case 'receipt.correctPayments': {
        // A cancelled receipt stays as it is.
        const { id, payments } = operation.payload
        const receipt = this.get('receipts', id)
        if (!receipt) return false
        if (receipt.cancelledAt === null) {
          this.change('receipts', id, { payments })
          this.audit({ entity: 'receipt', entityId: id, action: 'correctPayments', changes: { payments: { old: receipt.payments, new: payments } } })
        }
        return true
      }
      case 'receipt.cancel': {
        // Cancelling a cancelled receipt changes nothing. The cancels come
        // from the receipt's own sales, at its time.
        const { id, cancelledAt } = operation.payload
        const receipt = this.get('receipts', id)
        if (!receipt) return false
        if (receipt.cancelledAt !== null) return true
        this.change('receipts', id, { cancelledAt, cancelledBy: FAKE_USER })
        const sales = [...this.rows.values()].flatMap(({ kind, row }) =>
          kind === 'stockMovements' && row.type === 'sale' && row.sourceId === id ? [row] : [])
        for (const sale of sales) {
          this.save('stockMovements', {
            ...sale,
            ...created(cancelMovementId(sale.id)),
            type: 'cancel',
            quantityDelta: -sale.quantityDelta,
            createdBy: FAKE_USER,
            deviceId: operation.deviceId,
          })
        }
        this.audit({ entity: 'receipt', entityId: id, action: 'cancel', changes: {} })
        return true
      }
      case 'cashEntry.create': {
        const { payload } = operation
        if (!this.get('shifts', payload.shiftId)) return false
        this.save('cashEntries', { ...created(payload.id), ...payload, createdBy: FAKE_USER })
        return true
      }
    }
  }

  // Changes a product and audits the fields that really changed, old and new.
  private changeProduct(action: 'update' | 'delete' | 'restore', id: string, changes: Partial<Product>): boolean {
    const before = this.get('products', id)
    if (!this.change('products', id, changes) || !before) return false
    const fields = changedFields(before, changes)
    if (fields) this.audit({ entity: 'product', entityId: id, action, changes: fields })
    return true
  }

  private audit(entry: DistributiveOmit<AuditLogEntry, 'id' | 'tenantId' | 'actorId' | 'actorName' | 'at'>): void {
    const id = `0190a5d0-0000-7000-9000-${String(this.seq + 1).padStart(12, '0')}`
    const actorName = this.bootstrapResponse.profile.displayName
    this.save('auditLog', { ...entry, id, tenantId: FAKE_TENANT, actorId: FAKE_USER, actorName, at: AT })
  }

  private get<K extends Kind>(kind: K, id: string): Tables[K] | undefined {
    return this.rows.get(`${kind}:${id}`)?.row as Tables[K] | undefined
  }

  // Stores the row's new version at the end of the sequence.
  private save<K extends Kind>(kind: K, row: Tables[K]): void {
    const key = `${kind}:${row.id}`
    this.rows.delete(key)
    this.rows.set(key, { seq: ++this.seq, kind, row } as ServerRow)
  }

  private change<K extends SyncedKind>(kind: K, id: string, changes: Partial<Tables[K]>): boolean {
    const row = this.get(kind, id)
    if (!row) return false
    this.save(kind, { ...row, ...changes, updatedAt: AT, version: row.version + 1 })
    return true
  }

  private takeFailure(method: Method) {
    const index = this.failures.findIndex((failure) => failure.method === method)
    return index === -1 ? undefined : this.failures.splice(index, 1)[0]
  }
}
