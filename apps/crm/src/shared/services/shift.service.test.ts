import type { AuditLogEntry } from '@auto-crm/core'
import { shiftId } from '@auto-crm/core'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ReceiptService } from './receipt.service'
import { RefundService } from './refund.service'
import { ShiftService } from './shift.service'
import type { TestShop } from './test-shop'
import { createTestShop, serverProduct, serverRegister, serverSettings, serverShift, TEST_NOW, TEST_TENANT, TEST_USER, testId } from './test-shop'

// The real gateway reads Vite env vars and `window`, which tests don't have.
vi.mock('@/gateway', () => ({ gateway: {} }))

const REGISTER = testId(1)
const SHIFT = shiftId(REGISTER, '2026-11-22')

let shop: TestShop

afterEach(() => {
  shop.db.close()
})

const open = async (role: 'admin' | 'staff' = 'staff', seed: Parameters<TestShop['seed']>[0] = {}) => {
  shop = createTestShop(role)
  await shop.seed({ settings: serverSettings({ shiftsEnabled: true }), registers: [serverRegister(REGISTER)], ...seed })
  return new ShiftService(shop.access)
}

describe('ShiftService registers', () => {
  it('lists live registers by name, unsynced ones included', async () => {
    const service = await open('admin', { registers: [serverRegister(REGISTER, { name: 'Склад' }), serverRegister(testId(2), { name: 'Стара', deletedAt: TEST_NOW })] })
    await service.createRegister(' Головна ')
    expect((await service.registers()).map((row) => [row.name, row.pending])).toStrictEqual([['Головна', true], ['Склад', false]])
  })

  it('renames and deletes, based on the current version', async () => {
    const service = await open('admin')
    await service.renameRegister(REGISTER, 'Каса 1')
    expect(await shop.outbox()).toStrictEqual([])
    await service.renameRegister(REGISTER, 'Головна')
    await service.deleteRegister(REGISTER)
    expect(await shop.outbox()).toMatchObject([
      { type: 'register.update', baseVersion: 2, payload: { id: REGISTER, changes: { name: 'Головна' } } },
      { type: 'register.delete', baseVersion: 2, payload: { id: REGISTER } },
    ])
    expect(await service.registers()).toStrictEqual([])
  })

  it('leaves registers to admins', async () => {
    const service = await open('staff')
    await expect(service.createRegister('Моя')).rejects.toMatchObject({ code: 'forbidden' })
    await expect(service.createRegister(' ')).rejects.toMatchObject({ code: 'invalid' })
  })
})

describe('ShiftService shifts', () => {
  it('opens today\'s shift under the id its register and day give', async () => {
    const service = await open()
    expect(await service.saleContext(REGISTER)).toMatchObject({ register: { id: REGISTER }, shift: null, state: 'notOpened' })

    expect(await service.openShift(REGISTER, 50_000)).toBe(SHIFT)
    expect(await shop.outbox()).toMatchObject([{
      type: 'shift.open',
      payload: { id: SHIFT, registerId: REGISTER, day: '2026-11-22', openingCashMinor: 50_000, openedAt: TEST_NOW },
    }])
    expect(await service.saleContext(REGISTER)).toMatchObject({ shift: { id: SHIFT, openedBy: TEST_USER, pending: true }, state: 'open' })
  })

  it('adds nothing when the shift is open already', async () => {
    const service = await open('staff', { shifts: [serverShift(REGISTER)] })
    expect(await service.openShift(REGISTER, 1)).toBe(SHIFT)
    expect(await shop.outbox()).toStrictEqual([])
  })

  it('closes a shift with the counted cash, once', async () => {
    const service = await open('staff', { shifts: [serverShift(REGISTER)] })
    await service.closeShift(SHIFT, 70_000)
    expect(await shop.outbox()).toMatchObject([{ type: 'shift.close', payload: { id: SHIFT, closingCashMinor: 70_000, closedAt: TEST_NOW } }])
    expect(await service.saleContext(REGISTER)).toMatchObject({ state: 'closed' })
    await expect(service.closeShift(SHIFT, 1)).rejects.toMatchObject({ code: 'notFound' })
  })

  it('leaves a shift that ended at midnight closed: its cash is calculated, not counted', async () => {
    const yesterday = serverShift(REGISTER, { id: shiftId(REGISTER, '2026-11-21'), day: '2026-11-21' })
    const service = await open('admin', { shifts: [yesterday] })
    expect(await service.saleContext(REGISTER)).toMatchObject({ shift: null, state: 'notOpened' })
    await expect(service.closeShift(yesterday.id, 64_000)).rejects.toMatchObject({ code: 'notFound' })
    expect(await shop.outbox()).toStrictEqual([])
  })

  it('refuses a shift on a register that is gone, or a negative count', async () => {
    const service = await open()
    await expect(service.openShift(testId(9), 0)).rejects.toMatchObject({ code: 'notFound' })
    await expect(service.openShift(REGISTER, -1)).rejects.toMatchObject({ code: 'invalid' })
  })

  it('has no sale context when the shop has shifts off, or none for a register that is gone', async () => {
    shop = createTestShop('staff')
    await shop.seed({ settings: serverSettings(), registers: [serverRegister(REGISTER)] })
    expect(await new ShiftService(shop.access).saleContext(REGISTER)).toBeNull()
    shop.db.close()

    const service = await open()
    expect(await service.saleContext(testId(9))).toStrictEqual({ register: null, shift: null, state: 'notOpened' })
    expect(await service.saleContext(null)).toStrictEqual({ register: null, shift: null, state: 'notOpened' })
  })
})

describe('ShiftService.day', () => {
  it('gathers the day\'s shifts with their receipts and lines, unsynced ones included', async () => {
    const service = await open('admin', {
      shifts: [serverShift(REGISTER), serverShift(REGISTER, { id: shiftId(REGISTER, '2026-11-21'), day: '2026-11-21' })],
      products: [serverProduct(testId(10), { name: 'Фільтр' })],
    })
    await new ReceiptService(shop.access, service).create({ shiftId: SHIFT, payment: { method: 'card' }, lines: [{ productId: testId(10), quantity: 2 }] })

    const day = await service.day('2026-11-22')
    expect(day.today).toBe('2026-11-22')
    expect(day.shifts.map(({ shift, registerName }) => [shift.id, registerName])).toStrictEqual([[SHIFT, 'Каса 1']])
    expect(day.receipts).toMatchObject([{ shiftId: SHIFT, payments: { cashMinor: 0, cardMinor: 50_000, transferMinor: 0 }, pending: true }])
    expect(day.lines).toMatchObject([{ productId: testId(10), quantityDelta: -2, sourceType: 'receipt', sourceId: day.receipts[0]?.id }])
    expect(day.productNames.get(testId(10))).toBe('Фільтр')

    await new RefundService(shop.access, service).create({ shiftId: SHIFT, method: 'cash', lines: [{ productId: testId(10), quantity: 1 }] })
    const withRefund = await service.day('2026-11-22')
    expect(withRefund.refunds).toMatchObject([{ shiftId: SHIFT, payments: { cashMinor: 25_000 }, pending: true }])
    expect(withRefund.lines.filter((line) => line.sourceType === 'refund')).toMatchObject([{ productId: testId(10), quantityDelta: 1 }])
  })

  it('adds the day\'s cash entries and the audit log\'s corrections of its shifts and receipts', async () => {
    const audit = (n: number, fields: object) => ({ id: testId(n), tenantId: TEST_TENANT, actorId: TEST_USER, actorName: 'Олена', at: TEST_NOW, ...fields }) as AuditLogEntry
    const shiftCorrection = audit(60, { entity: 'shift', entityId: SHIFT, action: 'correct', changes: { openingCashMinor: { old: 50_000, new: 40_000 } } })
    const service = await open('admin', {
      shifts: [serverShift(REGISTER)],
      auditLog: [
        shiftCorrection,
        // Another day's shift, and a product: left out.
        audit(61, { entity: 'shift', entityId: shiftId(REGISTER, '2026-11-21'), action: 'correct', changes: {} }),
        audit(62, { entity: 'product', entityId: testId(10), action: 'update', changes: {} }),
      ],
    })
    await service.recordCash(SHIFT, { kind: 'out', amountMinor: 5_000, note: 'Постачальнику' })

    const day = await service.day('2026-11-22')
    expect(day.cashEntries).toMatchObject([{ shiftId: SHIFT, kind: 'out', amountMinor: 5_000, note: 'Постачальнику', pending: true }])
    expect(day.corrections).toStrictEqual([shiftCorrection])
  })

  it('is for admins only', async () => {
    const service = await open('staff')
    await expect(service.day('2026-11-22')).rejects.toMatchObject({ code: 'forbidden' })
  })
})

describe('ShiftService corrections', () => {
  it('corrects the opening cash, and the counted cash only once someone counted it', async () => {
    const service = await open('admin', { shifts: [serverShift(REGISTER)] })
    await expect(service.correct(SHIFT, { closingCashMinor: 1 })).rejects.toMatchObject({ code: 'notFound' })
    await service.correct(SHIFT, { openingCashMinor: 40_000 })
    expect(await shop.outbox()).toMatchObject([{ type: 'shift.correct', payload: { id: SHIFT, openingCashMinor: 40_000 } }])
    expect((await service.day('2026-11-22')).shifts[0]?.shift).toMatchObject({ openingCashMinor: 40_000, pending: true })
  })

  it('sends only the figures that change', async () => {
    const service = await open('admin', { shifts: [serverShift(REGISTER, { closedAt: TEST_NOW, closedBy: TEST_USER, closingCashMinor: 70_000 })] })
    await service.correct(SHIFT, { openingCashMinor: 50_000, closingCashMinor: 70_000 })
    expect(await shop.outbox()).toStrictEqual([])
    await service.correct(SHIFT, { openingCashMinor: 50_000, closingCashMinor: 71_000 })
    const [operation] = await shop.outbox()
    expect(operation?.payload).toStrictEqual({ id: SHIFT, closingCashMinor: 71_000 })
  })

  it('leaves corrections to admins', async () => {
    const service = await open('staff', { shifts: [serverShift(REGISTER)] })
    await expect(service.correct(SHIFT, { openingCashMinor: 0 })).rejects.toMatchObject({ code: 'forbidden' })
  })
})

describe('ShiftService.recordCash', () => {
  it('records cash put in or taken out of an open shift, by anyone', async () => {
    const service = await open('staff', { shifts: [serverShift(REGISTER)] })
    await service.recordCash(SHIFT, { kind: 'in', amountMinor: 10_000, note: ' Розмін ' })
    expect(await shop.outbox()).toMatchObject([{
      type: 'cashEntry.create',
      payload: { shiftId: SHIFT, kind: 'in', amountMinor: 10_000, note: 'Розмін', currency: 'UAH', occurredAt: TEST_NOW },
    }])
  })

  it('needs an amount, a note and an open shift', async () => {
    const service = await open('staff', { shifts: [serverShift(REGISTER, { closedAt: TEST_NOW, closedBy: TEST_USER, closingCashMinor: 0 })] })
    await expect(service.recordCash(SHIFT, { kind: 'out', amountMinor: 0, note: 'x' })).rejects.toMatchObject({ code: 'invalid' })
    await expect(service.recordCash(SHIFT, { kind: 'out', amountMinor: 1, note: ' ' })).rejects.toMatchObject({ code: 'invalid' })
    await expect(service.recordCash(SHIFT, { kind: 'out', amountMinor: 1, note: 'x' })).rejects.toMatchObject({ code: 'shiftNotOpen' })
    expect(await shop.outbox()).toStrictEqual([])
  })
})
