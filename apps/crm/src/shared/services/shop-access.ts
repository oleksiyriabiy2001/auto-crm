import type { Id, Operation, Overlaid, OverlaidCatalog, OverlaidShifts, ShopSettings, StockMovement } from '@auto-crm/core'
import { can, OperationSchema, operationMovementIds, pendingMovements, replayCatalog, replaySettings, replayShifts, requiredCapability } from '@auto-crm/core'
import { v7 } from 'uuid'
import type { z } from 'zod'

import type { ShopContext } from '@/sync/sync.service'
import { syncService } from '@/sync/sync.service'

import { ServiceError } from './service-error'

export interface ShopAccessDeps {
  getContext: () => ShopContext | null
  requestSync: () => void
  newId: () => Id
  now: () => Date
}

// An operation before the envelope is added. Distributes over the union, so
// each operation type keeps its own payload.
// Builds one operation from the shop's current data; see `submit`.
export type OperationBuild = (context: ShopContext, catalog: OverlaidCatalog) => OperationDraft | null

export type OperationDraft = Operation extends infer O
  ? O extends Operation ? Omit<O, 'id' | 'clientTimestamp' | 'deviceId'> : never
  : never

// What every service needs from the open shop: the overlaid view of its
// data, and one way to add an operation to the outbox.
export class ShopAccess {
  constructor(private readonly deps: ShopAccessDeps) {}

  context(): ShopContext {
    const context = this.deps.getContext()
    if (!context) throw new ServiceError('notSignedIn')
    return context
  }

  newId(): Id {
    return this.deps.newId()
  }

  now(): Date {
    return this.deps.now()
  }

  requestSync(): void {
    this.deps.requestSync()
  }

  // Validates input at the service boundary. Text comes back trimmed.
  parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
    const result = schema.safeParse(input)
    if (!result.success) throw new ServiceError('invalid', { cause: result.error })
    return result.data
  }

  async unconfirmed(context: ShopContext): Promise<Operation[]> {
    return (await context.repositories.outbox.listUnconfirmed(context.userId)).map((entry) => entry.operation)
  }

  // The server's catalog with the user's unconfirmed operations on top.
  async catalog(context: ShopContext, operations: readonly Operation[]): Promise<OverlaidCatalog> {
    const { categories, products, barcodes } = context.repositories
    const [categoryRows, productRows, barcodeRows] = await Promise.all([categories.list(), products.list(), barcodes.list()])
    return replayCatalog({ categories: categoryRows, products: productRows, barcodes: barcodeRows }, operations, context)
  }

  // The shop's settings with the user's unconfirmed edits on top. Undefined
  // until the first pull brings the row.
  async settings(context: ShopContext, operations: readonly Operation[]): Promise<Overlaid<ShopSettings> | undefined> {
    return replaySettings(await context.repositories.shopSettings.get(), operations)
  }

  // Registers, shifts, receipts, refunds and cash entries with the user's
  // unconfirmed operations on top.
  async shiftRows(context: ShopContext, operations: readonly Operation[]): Promise<OverlaidShifts> {
    const { cashRegisters, shifts, receipts, refunds, cashEntries } = context.repositories
    const [registerRows, shiftRows, receiptRows, refundRows, cashEntryRows] = await Promise.all([
      cashRegisters.list(),
      shifts.list(),
      receipts.list(),
      refunds.list(),
      cashEntries.list(),
    ])
    return replayShifts({ registers: registerRows, shifts: shiftRows, receipts: receiptRows, refunds: refundRows, cashEntries: cashEntryRows }, operations, context)
  }

  // The user's movements the local ledger does not hold yet.
  async pendingMovements(context: ShopContext, operations: readonly Operation[]): Promise<Overlaid<StockMovement>[]> {
    const known = new Set<Id>()
    for (const id of operations.flatMap(operationMovementIds)) {
      if (await context.repositories.movements.has(id)) known.add(id)
    }
    return pendingMovements(operations, known, context)
  }

  // Runs `build` and adds the operation it returns to the outbox, in one
  // transaction, so the checks and the write see the same data. `build` may
  // read through the repositories and throws a ServiceError to refuse; it
  // returns null when there is nothing to change. Returns the operation added.
  async submit(build: OperationBuild): Promise<Operation | null> {
    return (await this.submitMany([build]))[0] ?? null
  }

  // Like `submit` for several operations at once, all or nothing: one refusal
  // saves none of them. Each build sees the catalog with the operations built
  // before it applied, and the sync is requested once. Returns the operations
  // added, in order.
  async submitMany(builds: readonly OperationBuild[]): Promise<Operation[]> {
    const context = this.context()
    const operations = await context.transactions.run(async () => {
      let catalog = await this.catalog(context, await this.unconfirmed(context))
      const added: Operation[] = []
      for (const build of builds) {
        const draft = build(context, catalog)
        if (draft === null) continue
        const operation = this.parse(OperationSchema, {
          ...draft,
          id: this.deps.newId(),
          clientTimestamp: this.deps.now().toISOString(),
          deviceId: context.deviceId,
        })
        if (!can(context.role, requiredCapability(operation))) throw new ServiceError('forbidden')
        await context.repositories.outbox.add({ operation, userId: context.userId, status: 'pending' })
        catalog = replayCatalog(catalog, [operation], context)
        added.push(operation)
      }
      return added
    })
    if (operations.length > 0) this.deps.requestSync()
    return operations
  }
}

export const shopAccess = new ShopAccess({
  getContext: () => syncService.getContext(),
  requestSync: () => {
    syncService.requestSync()
  },
  newId: v7,
  now: () => new Date(),
})
