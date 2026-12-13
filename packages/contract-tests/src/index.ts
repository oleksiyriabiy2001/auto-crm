// The shared RemoteGateway contract suite from SPEC.md ("Contract tests").
// Every adapter runs it against a real backend: Supabase now, the Node.js
// backend before cutover. It only talks to the gateway interface.
import { beforeAll, describe, expect, it } from 'vitest'
import type { AuditLogEntry, Operation, PaymentMethod, ProductFields, PullResponse, RemoteGateway, ShopSettings, ShopSettingsFields } from '@auto-crm/core'
import { cancelMovementId, shiftId } from '@auto-crm/core'

// Available in browsers and Node; declared here because this package has
// neither DOM nor Node types.
declare const crypto: { randomUUID: () => string }

export interface ContractUser {
  gateway: RemoteGateway // not signed in yet
  userId: string
  email: string
  password: string
}

export interface ContractShop {
  tenantId: string
  admin: ContractUser
  staff: ContractUser
}

export interface ContractHarness {
  // Provisions two new, empty shops, each with an active admin and staff and
  // the settings row the server creates with a shop.
  createShops: () => Promise<{ shopA: ContractShop, shopB: ContractShop }>
  // A gateway whose backend cannot be reached, as when the device is offline.
  createUnreachableGateway: () => RemoteGateway
  // Sets the shop's status to suspended, the platform owner's switch.
  suspendShop: (tenantId: string) => Promise<void>
}

const DEVICE_ID = '0190a5d0-0000-7000-8000-000000000001'

const newId = (): string => crypto.randomUUID()

const envelope = () => ({ id: newId(), clientTimestamp: new Date().toISOString(), deviceId: DEVICE_ID })

const productFields = (name: string, sku: string | null): ProductFields => ({
  sku,
  name,
  description: null,
  categoryId: null,
  unit: 'pcs',
  costPriceMinor: 18_000,
  salePriceMinor: 25_000,
  currency: 'UAH',
  minStock: null,
  locationNote: null,
  isActive: true,
})

const createProduct = (id: string, name: string, barcodes: string[] = [], sku: string | null = null): Operation => ({
  ...envelope(),
  type: 'product.create',
  payload: {
    id,
    ...productFields(name, sku),
    barcodes: barcodes.map((barcode) => ({ id: newId(), barcode, symbology: null })),
  },
})

const updateProduct = (id: string, name: string): Operation => ({
  ...envelope(),
  type: 'product.update',
  baseVersion: 1,
  payload: { id, changes: { name } },
})

const deleteProduct = (id: string): Operation => ({
  ...envelope(),
  type: 'product.delete',
  baseVersion: 1,
  payload: { id },
})

const createCategory = (id: string, name: string, parentId: string | null = null): Operation => ({
  ...envelope(),
  type: 'category.create',
  payload: { id, name, parentId },
})

const updateCategory = (id: string, changes: { name?: string, parentId?: string | null }): Operation => ({
  ...envelope(),
  type: 'category.update',
  baseVersion: 1,
  payload: { id, changes },
})

const moveStock = (productId: string, type: 'receive' | 'sale' | 'adjustment', quantityDelta: number, note: string | null = null): Operation => ({
  ...envelope(),
  type: 'stock.move',
  payload: {
    id: newId(),
    productId,
    type,
    quantityDelta,
    unitCostMinor: 18_000,
    unitPriceMinor: 25_000,
    currency: 'UAH',
    note,
    occurredAt: new Date().toISOString(),
  },
})

// The shop's settings row is its own id. Edits are last write wins, so the
// base version need not be the latest.
const updateSettings = (tenantId: string, changes: Partial<ShopSettingsFields>): Operation => ({
  ...envelope(),
  type: 'settings.update',
  baseVersion: 1,
  payload: { id: tenantId, changes },
})

const createRegister = (id: string, name: string): Operation => ({
  ...envelope(),
  type: 'register.create',
  payload: { id, name },
})

// Under the id its register and day give, as every device derives it.
const openShift = (registerId: string, day: string, openingCashMinor: number, id = shiftId(registerId, day)): Operation => ({
  ...envelope(),
  type: 'shift.open',
  payload: { id, registerId, day, openingCashMinor, currency: 'UAH', openedAt: `${day}T06:00:00.000Z` },
})

const closeShift = (id: string, closingCashMinor: number, closedAt: string): Operation => ({
  ...envelope(),
  type: 'shift.close',
  payload: { id, closingCashMinor, closedAt },
})

// One line per product, each selling one unit at 290,00, all of what is due
// paid one way.
const createReceipt = (id: string, shift: string, productIds: string[], paymentMethod: PaymentMethod, occurredAt: string, discountMinor = 0): Operation => {
  const due = 29_000 * productIds.length - discountMinor
  return {
    ...envelope(),
    type: 'receipt.create',
    payload: {
      id,
      shiftId: shift,
      payments: {
        cashMinor: paymentMethod === 'cash' ? due : 0,
        cardMinor: paymentMethod === 'card' ? due : 0,
        transferMinor: paymentMethod === 'transfer' ? due : 0,
      },
      discountMinor,
      currency: 'UAH',
      occurredAt,
      lines: productIds.map((productId) => ({ id: newId(), productId, quantityDelta: -1, unitPriceMinor: 29_000, unitCostMinor: 18_000 })),
    },
  }
}

// "accepted", "duplicate" or the rejection reason of a single operation.
const outcome = async (gateway: RemoteGateway, operation: Operation): Promise<string | undefined> => {
  const { results } = await gateway.pushOperations({ operations: [operation] })
  const result = results[0]
  return result?.status === 'rejected' ? result.reason : result?.status
}

// Pulls every page from `cursor` and returns all batches.
const pullAll = async (gateway: RemoteGateway, cursor: string | null = null): Promise<PullResponse[]> => {
  const pages: PullResponse[] = []
  let page = await gateway.pullChanges({ cursor })
  pages.push(page)
  while (page.hasMore) {
    page = await gateway.pullChanges({ cursor: page.cursor })
    pages.push(page)
  }
  return pages
}

// Every audit entry after `cursor`, across pages.
const pullAuditAll = async (gateway: RemoteGateway, cursor: string | null = null): Promise<{ entries: AuditLogEntry[], cursor: string }> => {
  let page = await gateway.pullAuditLog({ cursor })
  const entries = [...page.entries]
  while (page.hasMore) {
    page = await gateway.pullAuditLog({ cursor: page.cursor })
    entries.push(...page.entries)
  }
  return { entries, cursor: page.cursor }
}

// Every settings row a user receives from a full pull.
const pulledSettings = async (gateway: RemoteGateway): Promise<ShopSettings[]> =>
  (await pullAll(gateway)).flatMap((page) => page.changes.shopSettings)

const productIds = (pages: PullResponse[]): string[] =>
  pages.flatMap((page) => page.changes.products.map((product) => product.id))

export const describeGatewayContract = (harness: ContractHarness): void => {
  describe('RemoteGateway contract', () => {
    let shopA: ContractShop
    let shopB: ContractShop

    beforeAll(async () => {
      ({ shopA, shopB } = await harness.createShops())
      for (const user of [shopA.admin, shopA.staff, shopB.admin, shopB.staff]) {
        await user.gateway.auth.signIn(user.email, user.password)
      }
    })

    describe('auth', () => {
      it('returns the signed-in session', async () => {
        const session = await shopA.staff.gateway.auth.getSession()
        expect(session?.userId).toBe(shopA.staff.userId)
        expect(session?.email).toBe(shopA.staff.email)
      })

      it('rejects a wrong password as invalid credentials', async () => {
        await expect(shopB.staff.gateway.auth.signIn(shopB.staff.email, 'wrong-password'))
          .rejects.toMatchObject({ name: 'GatewayError', code: 'invalidCredentials' })
      })

      it('changes the password of the signed-in user', async () => {
        const { gateway, email, password } = shopB.admin
        const newPassword = `${password}-new`
        await expect(gateway.auth.updatePassword(password)).rejects.toMatchObject({ code: 'samePassword' })
        await gateway.auth.updatePassword(newPassword)
        await expect(gateway.auth.signIn(email, password)).rejects.toMatchObject({ code: 'invalidCredentials' })
        await gateway.auth.signIn(email, newPassword)
        shopB.admin.password = newPassword
      })

      it('has no session after signing out, and can sign in again', async () => {
        const { gateway, email, password } = shopB.staff
        await gateway.auth.signOut()
        expect(await gateway.auth.getSession()).toBeNull()
        await expect(gateway.pullChanges({ cursor: null })).rejects.toMatchObject({ code: 'sessionExpired' })
        await expect(gateway.pushOperations({ operations: [createProduct(newId(), 'Signed out')] }))
          .rejects.toMatchObject({ code: 'sessionExpired' })
        await gateway.auth.signIn(email, password)
        expect((await gateway.auth.getSession())?.userId).toBe(shopB.staff.userId)
      })
    })

    describe('errors', () => {
      it('reports an unreachable backend as a network error', async () => {
        await expect(harness.createUnreachableGateway().pullChanges({ cursor: null }))
          .rejects.toMatchObject({ name: 'GatewayError', code: 'network' })
      })

      it('reports a suspended shop as access denied', async () => {
        const { shopA: suspended } = await harness.createShops()
        await suspended.staff.gateway.auth.signIn(suspended.staff.email, suspended.staff.password)
        await harness.suspendShop(suspended.tenantId)
        await expect(suspended.staff.gateway.pullChanges({ cursor: null }))
          .rejects.toMatchObject({ name: 'GatewayError', code: 'accessDenied' })
      })
    })

    describe('bootstrap', () => {
      it('returns the caller\'s shop, profile and role', async () => {
        const { tenant, profile, membership } = await shopA.staff.gateway.bootstrap()
        expect(tenant.id).toBe(shopA.tenantId)
        expect(profile.id).toBe(shopA.staff.userId)
        expect(membership.role).toBe('staff')
      })

      it('names the shop\'s members, and no one from another shop', async () => {
        const { members } = await shopA.staff.gateway.bootstrap()
        expect(members.map((member) => member.userId).sort()).toStrictEqual([shopA.admin.userId, shopA.staff.userId].sort())
        expect(members.every((member) => member.displayName.length > 0)).toBe(true)
      })
    })

    describe('tenant isolation', () => {
      const productA = newId()
      const productB = newId()

      beforeAll(async () => {
        expect(await outcome(shopA.admin.gateway, createProduct(productA, 'Product A'))).toBe('accepted')
        expect(await outcome(shopB.admin.gateway, createProduct(productB, 'Product B'))).toBe('accepted')
      })

      it('a user of shop A never reads shop B', async () => {
        const ids = productIds(await pullAll(shopA.staff.gateway))
        expect(ids).toContain(productA)
        expect(ids).not.toContain(productB)
      })

      it('a user of shop B never reads shop A', async () => {
        const ids = productIds(await pullAll(shopB.staff.gateway))
        expect(ids).toContain(productB)
        expect(ids).not.toContain(productA)
      })

      it('a user of shop A cannot change shop B', async () => {
        expect(await outcome(shopA.admin.gateway, updateProduct(productB, 'Hacked'))).toBe('notFound')
        expect(await outcome(shopA.admin.gateway, moveStock(productB, 'receive', 1))).toBe('notFound')
        const productInB = (await pullAll(shopB.admin.gateway)).flatMap((page) => page.changes.products).find((p) => p.id === productB)
        expect(productInB?.name).toBe('Product B')
      })
    })

    describe('role table', () => {
      const productId = newId()

      beforeAll(async () => {
        expect(await outcome(shopA.admin.gateway, createProduct(productId, 'Role test'))).toBe('accepted')
      })

      it.each([
        ['staff', 'creates a product', 'accepted', () => createProduct(newId(), 'By staff')],
        ['staff', 'records a sale', 'accepted', () => moveStock(productId, 'sale', -1)],
        ['staff', 'edits a product', 'forbidden', () => updateProduct(productId, 'Edited')],
        ['staff', 'deletes a product', 'forbidden', () => deleteProduct(productId)],
        ['staff', 'records an adjustment', 'forbidden', () => moveStock(productId, 'adjustment', 1, 'Перерахунок')],
        ['staff', 'creates a category', 'forbidden', () => createCategory(newId(), 'By staff')],
        ['admin', 'creates a category', 'accepted', () => createCategory(newId(), 'By admin')],
        ['admin', 'edits a product', 'accepted', () => updateProduct(productId, 'Edited')],
        ['admin', 'records an adjustment', 'accepted', () => moveStock(productId, 'adjustment', 1, 'Перерахунок')],
        ['staff', 'edits the shop settings', 'forbidden', () => updateSettings(shopA.tenantId, { phone: '0' })],
        ['admin', 'edits the shop settings', 'accepted', () => updateSettings(shopA.tenantId, { address: 'Київ' })],
      ] as const)('%s %s: %s', async (role, _, expected, operation) => {
        expect(await outcome(shopA[role].gateway, operation())).toBe(expected)
      })
    })

    describe('categories', () => {
      it('a nested category arrives through pull', async () => {
        const parent = newId()
        const child = newId()
        expect(await outcome(shopA.admin.gateway, createCategory(parent, 'Оливи'))).toBe('accepted')
        expect(await outcome(shopA.admin.gateway, createCategory(child, 'Моторні', parent))).toBe('accepted')

        const categories = (await pullAll(shopA.staff.gateway)).flatMap((page) => page.changes.categories)
        expect(categories.find((category) => category.id === child)?.parentId).toBe(parent)
      })

      it('rejects a move under the category\'s own descendant', async () => {
        const parent = newId()
        const child = newId()
        await outcome(shopA.admin.gateway, createCategory(parent, 'Фільтри'))
        await outcome(shopA.admin.gateway, createCategory(child, 'Масляні', parent))
        expect(await outcome(shopA.admin.gateway, updateCategory(parent, { parentId: child }))).toBe('categoryCycle')
      })

      it('a user of shop A cannot read or change shop B categories', async () => {
        const categoryB = newId()
        expect(await outcome(shopB.admin.gateway, createCategory(categoryB, 'Category B'))).toBe('accepted')
        expect(await outcome(shopA.admin.gateway, updateCategory(categoryB, { name: 'Hacked' }))).toBe('notFound')
        expect(await outcome(shopA.admin.gateway, createCategory(newId(), 'Sneaky', categoryB))).toBe('notFound')
        const idsInA = (await pullAll(shopA.staff.gateway)).flatMap((page) => page.changes.categories.map((category) => category.id))
        expect(idsInA).not.toContain(categoryB)
      })
    })

    describe('shop settings', () => {
      it('each shop receives only its own settings row', async () => {
        expect((await pulledSettings(shopA.staff.gateway)).map((row) => row.id)).toStrictEqual([shopA.tenantId])
        expect((await pulledSettings(shopB.staff.gateway)).map((row) => row.id)).toStrictEqual([shopB.tenantId])
      })

      it('an admin\'s edit reaches staff, field by field, with a new version', async () => {
        const [before] = await pulledSettings(shopA.staff.gateway)
        const changes = { phone: '+380 44 000 00 00', iban: 'UA213223130000026007233566001', taxId: '12345678', defaultMinStock: 2.5 }
        expect(await outcome(shopA.admin.gateway, updateSettings(shopA.tenantId, changes))).toBe('accepted')

        const [after] = await pulledSettings(shopA.staff.gateway)
        expect(after).toMatchObject({ ...changes, displayName: before?.displayName })
        expect(after?.version).toBe((before?.version ?? 0) + 1)
      })

      it('rejects an IBAN whose checksum is wrong', async () => {
        expect(await outcome(shopA.admin.gateway, updateSettings(shopA.tenantId, { iban: 'UA213223130000026007233566002' })))
          .toBe('invalidPayload')
      })

      it('a user of shop A cannot change shop B settings', async () => {
        expect(await outcome(shopA.admin.gateway, updateSettings(shopB.tenantId, { displayName: 'Hacked' }))).toBe('notFound')
        expect((await pulledSettings(shopB.staff.gateway))[0]?.displayName).not.toBe('Hacked')
      })

      it('an admin pulls a settings edit with the old and new values', async () => {
        const { cursor } = await pullAuditAll(shopA.admin.gateway)
        expect(await outcome(shopA.admin.gateway, updateSettings(shopA.tenantId, { legalName: 'ФОП Тест' }))).toBe('accepted')
        const { entries } = await pullAuditAll(shopA.admin.gateway, cursor)
        expect(entries).toMatchObject([{
          entity: 'shop_settings',
          action: 'update',
          entityId: shopA.tenantId,
          actorId: shopA.admin.userId,
          changes: { legalName: { old: null, new: 'ФОП Тест' } },
        }])
      })
    })

    describe('cash registers and shifts', () => {
      const DAY = '2026-12-12'
      const register = newId()
      const product = newId()
      let shift: string

      beforeAll(async () => {
        shift = shiftId(register, DAY)
        expect(await outcome(shopA.admin.gateway, createRegister(register, 'Каса 1'))).toBe('accepted')
        expect(await outcome(shopA.admin.gateway, createProduct(product, 'Shift product'))).toBe('accepted')
      })

      it('staff cannot add a register', async () => {
        expect(await outcome(shopA.staff.gateway, createRegister(newId(), 'Моя'))).toBe('forbidden')
      })

      it('two devices opening the shift offline end up in one shift, the first opening\'s cash kept', async () => {
        expect(await outcome(shopA.staff.gateway, openShift(register, DAY, 50_000))).toBe('accepted')
        expect(await outcome(shopA.admin.gateway, openShift(register, DAY, 30_000))).toBe('accepted')

        const shifts = (await pullAll(shopA.admin.gateway)).flatMap((page) => page.changes.shifts)
        expect(shifts).toMatchObject([{ id: shift, registerId: register, day: DAY, openedBy: shopA.staff.userId, openingCashMinor: 50_000, closedAt: null }])
      })

      it('refuses a shift id that does not come from its register and day', async () => {
        expect(await outcome(shopA.staff.gateway, openShift(register, '2026-12-14', 0, newId()))).toBe('invalidPayload')
      })

      it('a receipt reaches other users with its seller and its lines as sales pointing at it', async () => {
        const receipt = newId()
        expect(await outcome(shopA.staff.gateway, createReceipt(receipt, shift, [product], 'card', `${DAY}T10:00:00.000Z`))).toBe('accepted')

        const pages = await pullAll(shopA.admin.gateway)
        expect(pages.flatMap((page) => page.changes.receipts).find((row) => row.id === receipt))
          .toMatchObject({ shiftId: shift, payments: { cashMinor: 0, cardMinor: 29_000, transferMinor: 0 }, createdBy: shopA.staff.userId })
        expect(pages.flatMap((page) => page.changes.stockMovements).filter((row) => row.sourceId === receipt))
          .toMatchObject([{ productId: product, type: 'sale', quantityDelta: -1, unitPriceMinor: 29_000, sourceType: 'receipt' }])
      })

      it('a discount reaches other users with its receipt, and cannot be more than the priced lines', async () => {
        const receipt = newId()
        expect(await outcome(shopA.staff.gateway, createReceipt(receipt, shift, [product], 'cash', `${DAY}T11:00:00.000Z`, 5_000))).toBe('accepted')
        expect(await outcome(shopA.staff.gateway, createReceipt(newId(), shift, [product], 'cash', `${DAY}T11:05:00.000Z`, 29_001))).toBe('invalidPayload')

        const receipts = (await pullAll(shopA.admin.gateway)).flatMap((page) => page.changes.receipts)
        expect(receipts.find((row) => row.id === receipt)?.discountMinor).toBe(5_000)
      })

      it('a receipt paid in parts reaches other users, and its parts must add up to what is due', async () => {
        const split = (receipt: string, cashMinor: number, cardMinor: number): Operation => {
          const operation = createReceipt(receipt, shift, [product], 'cash', `${DAY}T11:10:00.000Z`)
          if (operation.type === 'receipt.create') operation.payload.payments = { cashMinor, cardMinor, transferMinor: 0 }
          return operation
        }
        const receipt = newId()
        expect(await outcome(shopA.staff.gateway, split(receipt, 10_000, 19_000))).toBe('accepted')
        expect(await outcome(shopA.staff.gateway, split(newId(), 10_000, 10_000))).toBe('invalidPayload')

        const receipts = (await pullAll(shopA.admin.gateway)).flatMap((page) => page.changes.receipts)
        expect(receipts.find((row) => row.id === receipt)?.payments).toStrictEqual({ cashMinor: 10_000, cardMinor: 19_000, transferMinor: 0 })
      })

      it('a refund reaches other users, its line a return bringing the goods back', async () => {
        const refund = newId()
        const line = newId()
        const operation: Operation = {
          ...envelope(),
          type: 'refund.create',
          payload: {
            id: refund,
            shiftId: shift,
            payments: { cashMinor: 25_000, cardMinor: 0, transferMinor: 0 },
            currency: 'UAH',
            occurredAt: `${DAY}T11:20:00.000Z`,
            lines: [{ id: line, productId: product, quantityDelta: 1, unitPriceMinor: 29_000, unitCostMinor: 18_000 }],
          },
        }
        expect(await outcome(shopA.staff.gateway, operation)).toBe('accepted')

        const pages = await pullAll(shopA.admin.gateway)
        expect(pages.flatMap((page) => page.changes.refunds).find((row) => row.id === refund))
          .toMatchObject({ shiftId: shift, payments: { cashMinor: 25_000 }, createdBy: shopA.staff.userId })
        expect(pages.flatMap((page) => page.changes.stockMovements).find((row) => row.id === line))
          .toMatchObject({ type: 'return', quantityDelta: 1, sourceType: 'refund', sourceId: refund })
      })

      it('cash taken out reaches other users', async () => {
        const entry = newId()
        const operation: Operation = {
          ...envelope(),
          type: 'cashEntry.create',
          payload: { id: entry, shiftId: shift, kind: 'out', amountMinor: 5_000, note: 'Постачальнику', currency: 'UAH', occurredAt: `${DAY}T11:30:00.000Z` },
        }
        expect(await outcome(shopA.staff.gateway, operation)).toBe('accepted')

        const entries = (await pullAll(shopA.admin.gateway)).flatMap((page) => page.changes.cashEntries)
        expect(entries.find((row) => row.id === entry)).toMatchObject({ shiftId: shift, kind: 'out', amountMinor: 5_000, createdBy: shopA.staff.userId })
      })

      it('an admin corrects a receipt\'s payments and cancels it; the cancel lines have the ids every device derives', async () => {
        const receipt = newId()
        const sale = createReceipt(receipt, shift, [product], 'cash', `${DAY}T11:40:00.000Z`)
        expect(await outcome(shopA.staff.gateway, sale)).toBe('accepted')
        const saleLine = sale.type === 'receipt.create' ? sale.payload.lines[0] : undefined
        if (!saleLine) throw new Error('no sale line')
        const { cursor } = await pullAuditAll(shopA.admin.gateway)

        const correct: Operation = {
          ...envelope(),
          type: 'receipt.correctPayments',
          payload: { id: receipt, payments: { cashMinor: 0, cardMinor: 29_000, transferMinor: 0 } },
        }
        const cancel = (): Operation => ({
          ...envelope(),
          type: 'receipt.cancel',
          payload: {
            id: receipt,
            cancelledAt: `${DAY}T19:00:00.000Z`,
            occurredAt: `${DAY}T11:40:00.000Z`,
            currency: 'UAH',
            lines: [{ ...saleLine, id: cancelMovementId(saleLine.id), saleMovementId: saleLine.id, quantityDelta: 1 }],
          },
        })
        expect(await outcome(shopA.staff.gateway, correct)).toBe('forbidden')
        expect(await outcome(shopA.admin.gateway, correct)).toBe('accepted')
        expect(await outcome(shopA.admin.gateway, cancel())).toBe('accepted')
        expect(await outcome(shopA.admin.gateway, cancel())).toBe('accepted')

        const pages = await pullAll(shopA.staff.gateway)
        expect(pages.flatMap((page) => page.changes.receipts).find((row) => row.id === receipt))
          .toMatchObject({ payments: { cashMinor: 0, cardMinor: 29_000 }, cancelledAt: `${DAY}T19:00:00.000000Z`, cancelledBy: shopA.admin.userId })
        expect(pages.flatMap((page) => page.changes.stockMovements).filter((row) => row.type === 'cancel' && row.sourceId === receipt))
          .toMatchObject([{ id: cancelMovementId(saleLine.id), productId: product, quantityDelta: 1, occurredAt: `${DAY}T11:40:00.000000Z` }])

        const { entries } = await pullAuditAll(shopA.admin.gateway, cursor)
        expect(entries).toMatchObject([
          { entity: 'receipt', action: 'correctPayments', entityId: receipt, actorId: shopA.admin.userId },
          { entity: 'receipt', action: 'cancel', entityId: receipt },
        ])
      })

      it('keeps the first close, and still accepts a sale made after it', async () => {
        expect(await outcome(shopA.staff.gateway, closeShift(shift, 70_000, `${DAY}T18:00:00.000Z`))).toBe('accepted')
        expect(await outcome(shopA.admin.gateway, closeShift(shift, 1, `${DAY}T19:00:00.000Z`))).toBe('accepted')
        expect(await outcome(shopA.staff.gateway, createReceipt(newId(), shift, [product], 'cash', `${DAY}T18:30:00.000Z`))).toBe('accepted')

        const shifts = (await pullAll(shopA.admin.gateway)).flatMap((page) => page.changes.shifts)
        expect(shifts).toMatchObject([{ id: shift, closedBy: shopA.staff.userId, closingCashMinor: 70_000 }])
      })

      it('an admin corrects the counted cash, with the old value in the audit log; staff cannot', async () => {
        const correct: Operation = { ...envelope(), type: 'shift.correct', payload: { id: shift, closingCashMinor: 71_000 } }
        expect(await outcome(shopA.staff.gateway, correct)).toBe('forbidden')
        const { cursor } = await pullAuditAll(shopA.admin.gateway)
        expect(await outcome(shopA.admin.gateway, correct)).toBe('accepted')

        const shifts = (await pullAll(shopA.staff.gateway)).flatMap((page) => page.changes.shifts)
        expect(shifts).toMatchObject([{ id: shift, closingCashMinor: 71_000 }])
        const { entries } = await pullAuditAll(shopA.admin.gateway, cursor)
        expect(entries).toMatchObject([{ entity: 'shift', action: 'correct', entityId: shift, changes: { closingCashMinor: { old: 70_000, new: 71_000 } } }])
      })

      it('a user of shop B reads none of it and cannot sell into the shift', async () => {
        const pages = await pullAll(shopB.admin.gateway)
        expect(pages.flatMap((page) => [...page.changes.cashRegisters, ...page.changes.shifts, ...page.changes.receipts, ...page.changes.cashEntries])).toStrictEqual([])
        expect(await outcome(shopB.admin.gateway, { ...envelope(), type: 'shift.correct', payload: { id: shift, openingCashMinor: 0 } })).toBe('notFound')
        expect(await outcome(shopB.admin.gateway, createReceipt(newId(), shift, [product], 'cash', `${DAY}T12:00:00.000Z`))).toBe('notFound')
        expect(await outcome(shopB.admin.gateway, openShift(register, '2026-12-13', 0))).toBe('notFound')
      })
    })

    describe('repeated operations', () => {
      it('applies an operation once and reports repeats as duplicates', async () => {
        const productId = newId()
        await outcome(shopA.admin.gateway, createProduct(productId, 'Duplicate test'))
        const receive = moveStock(productId, 'receive', 3)

        expect(await outcome(shopA.staff.gateway, receive)).toBe('accepted')
        expect(await outcome(shopA.staff.gateway, receive)).toBe('duplicate')

        const movements = (await pullAll(shopA.staff.gateway))
          .flatMap((page) => page.changes.stockMovements)
          .filter((movement) => movement.productId === productId)
        expect(movements).toHaveLength(1)
      })
    })

    describe('tombstones', () => {
      it('a deleted product arrives as a tombstone after the cursor', async () => {
        const productId = newId()
        await outcome(shopA.admin.gateway, createProduct(productId, 'Tombstone test'))
        const { cursor } = (await pullAll(shopA.staff.gateway)).at(-1) ?? { cursor: null }

        expect(await outcome(shopA.admin.gateway, deleteProduct(productId))).toBe('accepted')

        const changed = (await pullAll(shopA.staff.gateway, cursor)).flatMap((page) => page.changes.products)
        expect(changed).toHaveLength(1)
        expect(changed[0]?.id).toBe(productId)
        expect(changed[0]?.deletedAt).not.toBeNull()
      })
    })

    describe('barcode conflicts', () => {
      it('rejects a barcode that already belongs to another product', async () => {
        expect(await outcome(shopA.admin.gateway, createProduct(newId(), 'First', ['4820000000017']))).toBe('accepted')
        expect(await outcome(shopA.staff.gateway, createProduct(newId(), 'Second', ['4820000000017']))).toBe('barcodeConflict')
      })

      it('allows the same barcode in another shop', async () => {
        expect(await outcome(shopB.admin.gateway, createProduct(newId(), 'Other shop', ['4820000000017']))).toBe('accepted')
      })
    })

    describe('audit log', () => {
      const productId = newId()
      const adjustment = moveStock(productId, 'adjustment', -2, 'Перерахунок')
      let cursor: string | null = null

      const auditFor = async (user: ContractUser, from: string | null = null) =>
        (await pullAuditAll(user.gateway, from)).entries.filter((entry) =>
          entry.entityId === productId || (entry.action === 'adjustment' && entry.changes.productId === productId))

      beforeAll(async () => {
        expect(await outcome(shopA.admin.gateway, createProduct(productId, 'Audit test'))).toBe('accepted')
        cursor = (await pullAuditAll(shopA.admin.gateway)).cursor
        expect(await outcome(shopA.admin.gateway, updateProduct(productId, 'Audited'))).toBe('accepted')
        expect(await outcome(shopA.admin.gateway, adjustment)).toBe('accepted')
      })

      it('an admin pulls a product edit with who made it and the old and new values', async () => {
        const edit = (await auditFor(shopA.admin, cursor)).find((entry) => entry.action === 'update')
        const { profile } = await shopA.admin.gateway.bootstrap()
        expect(edit).toMatchObject({
          tenantId: shopA.tenantId,
          actorId: shopA.admin.userId,
          actorName: profile.displayName,
          entity: 'product',
          changes: { name: { old: 'Audit test', new: 'Audited' } },
        })
      })

      it('an admin pulls an adjustment with its quantity and note', async () => {
        const entry = (await auditFor(shopA.admin, cursor)).find((e) => e.action === 'adjustment')
        expect(entry).toMatchObject({ entityId: adjustment.payload.id, changes: { productId, quantityDelta: -2, note: 'Перерахунок' } })
      })

      it('an admin pulls each entry once, by the audit cursor', async () => {
        const { cursor: last } = await pullAuditAll(shopA.admin.gateway, cursor)
        const again = await shopA.admin.gateway.pullAuditLog({ cursor: last })
        expect(again).toStrictEqual({ entries: [], cursor: last, hasMore: false })
      })

      it('staff pull no audit log, without an error', async () => {
        expect((await pullAuditAll(shopA.staff.gateway)).entries).toHaveLength(0)
      })

      it('an admin of another shop pulls none of it', async () => {
        expect(await auditFor(shopB.admin)).toHaveLength(0)
      })
    })

    describe('cursor paging', () => {
      it('pages through more rows than one batch without gaps or repeats', async () => {
        const created = Array.from({ length: 1001 }, () => newId())
        const { results } = await shopB.admin.gateway.pushOperations({
          operations: created.map((id, i) => createProduct(id, `Paging ${String(i)}`)),
        })
        expect(results.every((result) => result.status === 'accepted')).toBe(true)

        const pages = await pullAll(shopB.staff.gateway)
        expect(pages.length).toBeGreaterThan(1)
        const ids = productIds(pages)
        expect(new Set(ids).size).toBe(ids.length)
        expect(ids).toEqual(expect.arrayContaining(created))

        const last = pages.at(-1)
        const empty = await shopB.staff.gateway.pullChanges({ cursor: last?.cursor ?? null })
        expect(empty.hasMore).toBe(false)
        expect(empty.cursor).toBe(last?.cursor)
        expect(empty.changes.products).toHaveLength(0)
      })
    })
  })
}
