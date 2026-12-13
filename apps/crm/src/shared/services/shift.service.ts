import type { AuditLogEntry, CashEntry, CashRegister, Day, Id, Overlaid, Receipt, ReceiptLine, Refund, Shift, ShiftState } from '@auto-crm/core'
import { can, CashEntryKindSchema, CashRegisterFieldsSchema, dayInZone, DaySchema, IdSchema, MoneyMinorSchema, shiftId, shiftState, TextSchema } from '@auto-crm/core'
import { z } from 'zod'

import { ServiceError } from './service-error'
import type { ShopAccess } from './shop-access'
import { shopAccess } from './shop-access'
import { SHOP_TIME_ZONE } from '@/shared/utils/format'

// Where this device can sell (null when shifts are off): its register, if
// it is still there, and that register's shift today, if opened.
export interface SaleContext {
  register: Overlaid<CashRegister> | null
  shift: Overlaid<Shift> | null
  state: ShiftState | 'notOpened'
}

// What the shift report of one day is computed from (shiftReport in core):
// the day's shifts with their register's name, their receipts, refunds and
// cash entries, the lines of receipts and refunds, the user's unsynced ones
// included, and the audit log's corrections of those shifts and receipts
// (shiftCorrections).
export interface ShiftDay {
  today: Day
  shifts: { shift: Overlaid<Shift>, registerName: string }[]
  receipts: Overlaid<Receipt>[]
  refunds: Overlaid<Refund>[]
  cashEntries: Overlaid<CashEntry>[]
  lines: ReceiptLine[]
  corrections: AuditLogEntry[]
  productNames: ReadonlyMap<Id, string>
}

// An admin's correction of a shift's cash: either figure, or both.
const ShiftCorrectionSchema = z.object({
  openingCashMinor: MoneyMinorSchema.optional(),
  closingCashMinor: MoneyMinorSchema.optional(),
})
export type ShiftCorrection = z.input<typeof ShiftCorrectionSchema>

// Cash put into the drawer or taken out, and why.
const CashEntryInputSchema = z.object({
  kind: CashEntryKindSchema,
  amountMinor: MoneyMinorSchema.positive(),
  note: TextSchema,
})
export type CashEntryInput = z.input<typeof CashEntryInputSchema>

const byName = (a: CashRegister, b: CashRegister): number => a.name.localeCompare(b.name, 'uk')

// Cash registers and shifts (non-fiscal). Admins manage registers; anyone
// opens and closes the shift of the register their device is at. One shift
// per register per shop day, so two devices opening it offline open the same.
export class ShiftService {
  constructor(private readonly shop: ShopAccess) {}

  today(): Day {
    return dayInZone(this.shop.now().toISOString(), SHOP_TIME_ZONE)
  }

  // Live registers, by name.
  async registers(): Promise<Overlaid<CashRegister>[]> {
    const context = this.shop.context()
    const { registers } = await this.shop.shiftRows(context, await this.shop.unconfirmed(context))
    return registers.filter((row) => row.deletedAt === null).sort(byName)
  }

  async createRegister(name: string): Promise<Id> {
    const fields = this.shop.parse(CashRegisterFieldsSchema, { name })
    const id = this.shop.newId()
    await this.shop.submit(() => ({ type: 'register.create', payload: { id, ...fields } }))
    return id
  }

  async renameRegister(id: Id, name: string): Promise<void> {
    const fields = this.shop.parse(CashRegisterFieldsSchema, { name })
    const register = await this.liveRegister(id)
    if (register.name === fields.name) return
    await this.shop.submit(() => ({ type: 'register.update', baseVersion: register.version, payload: { id, changes: fields } }))
  }

  // Its shifts and receipts stay.
  async deleteRegister(id: Id): Promise<void> {
    const register = await this.liveRegister(id)
    await this.shop.submit(() => ({ type: 'register.delete', baseVersion: register.version, payload: { id } }))
  }

  // Null when the shop has shifts off. `registerId` is the device's register.
  async saleContext(registerId: Id | null): Promise<SaleContext | null> {
    const context = this.shop.context()
    const operations = await this.shop.unconfirmed(context)
    const [settings, rows] = await Promise.all([this.shop.settings(context, operations), this.shop.shiftRows(context, operations)])
    if (!settings?.shiftsEnabled) return null
    const register = rows.registers.find((row) => row.id === registerId && row.deletedAt === null) ?? null
    const today = this.today()
    const shift = register === null ? null : rows.shifts.find((row) => row.id === shiftId(register.id, today)) ?? null
    return { register, shift, state: shift === null ? 'notOpened' : shiftState(shift, today) }
  }

  // Opens the register's shift today. Opening an open shift changes nothing:
  // another device got there first, and its opening cash stays.
  async openShift(registerId: Id, openingCashMinor: number): Promise<Id> {
    const cash = this.shop.parse(MoneyMinorSchema, openingCashMinor)
    const register = await this.liveRegister(this.shop.parse(IdSchema, registerId))
    const day = this.today()
    const id = shiftId(register.id, day)
    const context = this.shop.context()
    const { shifts } = await this.shop.shiftRows(context, await this.shop.unconfirmed(context))
    if (shifts.some((row) => row.id === id)) return id
    await this.shop.submit(() => ({
      type: 'shift.open',
      payload: { id, registerId: register.id, day, openingCashMinor: cash, currency: 'UAH', openedAt: this.shop.now().toISOString() },
    }))
    return id
  }

  // Records the counted cash of today's open shift. One nobody closed ended at
  // midnight, its cash calculated, so there is nothing to close afterwards.
  async closeShift(id: Id, closingCashMinor: number): Promise<void> {
    const input = this.shop.parse(z.object({ id: IdSchema, cash: MoneyMinorSchema }), { id, cash: closingCashMinor })
    const context = this.shop.context()
    const { shifts } = await this.shop.shiftRows(context, await this.shop.unconfirmed(context))
    const shift = shifts.find((row) => row.id === input.id)
    if (!shift || shiftState(shift, this.today()) !== 'open') throw new ServiceError('notFound')
    await this.shop.submit(() => ({
      type: 'shift.close',
      payload: { id: input.id, closingCashMinor: input.cash, closedAt: this.shop.now().toISOString() },
    }))
  }

  // An admin corrects a shift's opening cash, or its counted cash once
  // someone counted it (SHF-6). A figure left as it was is not sent.
  async correct(id: Id, correction: ShiftCorrection): Promise<void> {
    const shiftIdInput = this.shop.parse(IdSchema, id)
    const { openingCashMinor, closingCashMinor } = this.shop.parse(ShiftCorrectionSchema, correction)
    const context = this.shop.context()
    if (!can(context.role, 'correctShifts')) throw new ServiceError('forbidden')
    const { shifts } = await this.shop.shiftRows(context, await this.shop.unconfirmed(context))
    const shift = shifts.find((row) => row.id === shiftIdInput)
    if (!shift || (closingCashMinor !== undefined && shift.closingCashMinor === null)) throw new ServiceError('notFound')
    const opening = openingCashMinor !== undefined && openingCashMinor !== shift.openingCashMinor ? openingCashMinor : undefined
    const closing = closingCashMinor !== undefined && closingCashMinor !== shift.closingCashMinor ? closingCashMinor : undefined
    if (opening === undefined && closing === undefined) return
    await this.shop.submit(() => ({
      type: 'shift.correct',
      payload: {
        id: shift.id,
        ...(opening === undefined ? {} : { openingCashMinor: opening }),
        ...(closing === undefined ? {} : { closingCashMinor: closing }),
      },
    }))
  }

  // Anyone at the register records cash put into its drawer or taken out,
  // while its shift is open here.
  async recordCash(id: Id, entry: CashEntryInput): Promise<void> {
    const shiftIdInput = this.shop.parse(IdSchema, id)
    const { kind, amountMinor, note } = this.shop.parse(CashEntryInputSchema, entry)
    const context = this.shop.context()
    const { shifts } = await this.shop.shiftRows(context, await this.shop.unconfirmed(context))
    const shift = shifts.find((row) => row.id === shiftIdInput)
    if (!shift || shiftState(shift, this.today()) !== 'open') throw new ServiceError('shiftNotOpen')
    await this.shop.submit(() => ({
      type: 'cashEntry.create',
      payload: { id: this.shop.newId(), shiftId: shift.id, kind, amountMinor, note, currency: 'UAH', occurredAt: this.shop.now().toISOString() },
    }))
  }

  // Admins only, like the cash figures it leads to.
  async day(day: Day): Promise<ShiftDay> {
    const wanted = this.shop.parse(DaySchema, day)
    const context = this.shop.context()
    if (!can(context.role, 'viewReports')) throw new ServiceError('forbidden')
    const operations = await this.shop.unconfirmed(context)
    const [rows, catalog, ledger, pending, audit] = await Promise.all([
      this.shop.shiftRows(context, operations),
      this.shop.catalog(context, operations),
      context.repositories.movements.list(),
      this.shop.pendingMovements(context, operations),
      context.repositories.auditLog.list(),
    ])
    // Deleted registers keep their shifts, and their names.
    const registerNames = new Map(rows.registers.map((row) => [row.id, row.name]))
    const shifts = rows.shifts
      .filter((shift) => shift.day === wanted)
      .map((shift) => ({ shift, registerName: registerNames.get(shift.registerId) ?? '' }))
      .sort((a, b) => a.registerName.localeCompare(b.registerName, 'uk'))
    const shiftIds = new Set(shifts.map(({ shift }) => shift.id))
    const receipts = rows.receipts.filter((receipt) => shiftIds.has(receipt.shiftId))
    const refunds = rows.refunds.filter((refund) => shiftIds.has(refund.shiftId))
    const sourceIds = new Set([...receipts, ...refunds].map((row) => row.id))
    const lines = [...ledger, ...pending].filter((line) => (line.sourceType === 'receipt' || line.sourceType === 'refund')
      && line.sourceId !== null && sourceIds.has(line.sourceId))
    const corrected = new Set([...shiftIds, ...receipts.map((receipt) => receipt.id)])
    return {
      today: this.today(),
      shifts,
      receipts,
      refunds,
      cashEntries: rows.cashEntries.filter((entry) => shiftIds.has(entry.shiftId)),
      lines,
      corrections: audit.filter((entry) => (entry.entity === 'shift' || entry.entity === 'receipt') && corrected.has(entry.entityId)),
      productNames: new Map(catalog.products.map((product) => [product.id, product.name])),
    }
  }

  private async liveRegister(id: Id): Promise<Overlaid<CashRegister>> {
    const register = (await this.registers()).find((row) => row.id === id)
    if (!register) throw new ServiceError('notFound')
    return register
  }
}

export const shiftService = new ShiftService(shopAccess)
