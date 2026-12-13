import { describe, expect, it } from 'vitest'
import { AuditLogEntrySchema, IbanSchema, ProductSchema, ShopSettingsSchema, StockMovementSchema, TaxIdSchema } from './entities'

const row = {
  id: '01890a5d-ac96-774b-bcce-b302099a8057',
  tenantId: '01890a5d-ac96-774b-bcce-b302099a8058',
  createdAt: '2026-11-21T10:00:00Z',
  updatedAt: '2026-11-21T10:00:00Z',
  deletedAt: null,
  version: 1,
}

const product = {
  ...row,
  sku: 'OIL-5W30',
  name: 'Олива 5W-30',
  description: null,
  categoryId: null,
  unit: 'l',
  costPriceMinor: 32_000,
  salePriceMinor: 41_500,
  currency: 'UAH',
  minStock: 4,
  locationNote: 'Стелаж 2',
  isActive: true,
}

const movement = {
  ...row,
  productId: '01890a5d-ac96-774b-bcce-b302099a8059',
  type: 'sale',
  quantityDelta: -1.5,
  unitCostMinor: 32_000,
  unitPriceMinor: 41_500,
  currency: 'UAH',
  note: null,
  occurredAt: '2026-11-21T10:00:00Z',
  createdBy: '01890a5d-ac96-774b-bcce-b302099a805a',
  deviceId: '01890a5d-ac96-774b-bcce-b302099a805b',
  sourceType: null,
  sourceId: null,
}

describe('ProductSchema', () => {
  it('accepts a valid product', () => {
    expect(ProductSchema.safeParse(product).success).toBe(true)
  })

  it('accepts a tombstone', () => {
    expect(ProductSchema.safeParse({ ...product, deletedAt: '2026-11-22T08:00:00Z' }).success).toBe(true)
  })

  it.each([
    ['an unknown unit', { unit: 'box' }],
    ['a fractional price', { salePriceMinor: 415.5 }],
    ['a negative threshold', { minStock: -1 }],
    ['a blank name', { name: ' ' }],
    ['a missing tenant', { tenantId: undefined }],
  ])('rejects %s', (_, override) => {
    expect(ProductSchema.safeParse({ ...product, ...override }).success).toBe(false)
  })
})

describe('StockMovementSchema', () => {
  it('accepts a valid movement', () => {
    expect(StockMovementSchema.safeParse(movement).success).toBe(true)
  })

  it('rejects an unknown movement type', () => {
    expect(StockMovementSchema.safeParse({ ...movement, type: 'transfer' }).success).toBe(false)
  })
})

describe('AuditLogEntrySchema', () => {
  const entry = {
    id: '01890a5d-ac96-774b-bcce-b302099a8060',
    tenantId: row.tenantId,
    actorId: '01890a5d-ac96-774b-bcce-b302099a8061',
    actorName: 'Олена',
    entityId: row.id,
    at: '2026-11-28T10:00:00.000000Z',
  }

  it('reads a product edit as old and new values per field', () => {
    const edit = { ...entry, entity: 'product', action: 'update', changes: { salePriceMinor: { old: 41_500, new: 45_000 } } }
    expect(AuditLogEntrySchema.parse(edit)).toStrictEqual(edit)
  })

  it('reads a delete and a restore', () => {
    const changes = { deletedAt: { old: null, new: '2026-11-28T10:00:00+00:00' } }
    expect(AuditLogEntrySchema.safeParse({ ...entry, entity: 'product', action: 'delete', changes }).success).toBe(true)
    expect(AuditLogEntrySchema.safeParse({ ...entry, entity: 'product', action: 'restore', changes }).success).toBe(true)
  })

  it('reads an adjustment with its product, quantity and note', () => {
    const adjustment = {
      ...entry,
      entity: 'stock_movement',
      action: 'adjustment',
      changes: { productId: row.id, quantityDelta: -2, note: 'Перерахунок' },
    }
    expect(AuditLogEntrySchema.parse(adjustment)).toStrictEqual(adjustment)
  })

  it('reads a settings edit as old and new values per field', () => {
    const edit = { ...entry, entity: 'shop_settings', action: 'update', changes: { phone: { old: null, new: '+380 44 000 00 00' } } }
    expect(AuditLogEntrySchema.parse(edit)).toStrictEqual(edit)
    expect(AuditLogEntrySchema.safeParse({ ...edit, action: 'delete' }).success).toBe(false)
  })

  it('reads shift and receipt corrections', () => {
    const shift = { ...entry, entity: 'shift', action: 'correct', changes: { closingCashMinor: { old: 79_000, new: 80_000 } } }
    expect(AuditLogEntrySchema.parse(shift)).toStrictEqual(shift)
    const payments = { cashMinor: 29_000, cardMinor: 0, transferMinor: 0 }
    const correct = { ...entry, entity: 'receipt', action: 'correctPayments', changes: { payments: { old: payments, new: { ...payments, cashMinor: 0, cardMinor: 29_000 } } } }
    expect(AuditLogEntrySchema.parse(correct)).toStrictEqual(correct)
    const cancel = { ...entry, entity: 'receipt', action: 'cancel', changes: {} }
    expect(AuditLogEntrySchema.parse(cancel)).toStrictEqual(cancel)
    expect(AuditLogEntrySchema.safeParse({ ...shift, action: 'update' }).success).toBe(false)
    expect(AuditLogEntrySchema.safeParse({ ...shift, changes: { openingCashMinor: { old: 1, new: -1 } } }).success).toBe(false)
  })

  it('refuses an action it does not know or a mismatched entity', () => {
    expect(AuditLogEntrySchema.safeParse({ ...entry, entity: 'product', action: 'merge', changes: {} }).success).toBe(false)
    expect(AuditLogEntrySchema.safeParse({ ...entry, entity: 'stock_movement', action: 'update', changes: {} }).success).toBe(false)
  })

  it('accepts an actor whose name is not readable', () => {
    const edit = { ...entry, actorName: null, entity: 'product', action: 'update', changes: { name: { old: 'A', new: 'B' } } }
    expect(AuditLogEntrySchema.safeParse(edit).success).toBe(true)
  })

  it('refuses a product change without old and new', () => {
    expect(AuditLogEntrySchema.safeParse({ ...entry, entity: 'product', action: 'update', changes: { name: 'X' } }).success).toBe(false)
  })
})

describe('ShopSettingsSchema', () => {
  const settings = {
    ...row,
    displayName: 'Автозапчастини на Лесі',
    legalName: 'ФОП Іваненко Іван Іванович',
    address: 'м. Київ, вул. Лесі Українки, 1',
    phone: '+380 44 000 00 00',
    email: 'shop@example.com',
    taxId: '1234567890',
    iban: 'UA213223130000026007233566001',
    defaultMinStock: 2.5,
    shiftsEnabled: true,
  }

  it('accepts filled settings and settings with only a name', () => {
    expect(ShopSettingsSchema.safeParse(settings).success).toBe(true)
    expect(ShopSettingsSchema.safeParse({
      ...settings,
      legalName: null,
      address: null,
      phone: null,
      email: null,
      taxId: null,
      iban: null,
      defaultMinStock: null,
    }).success).toBe(true)
  })

  it('refuses a bad email or a negative default threshold', () => {
    expect(ShopSettingsSchema.safeParse({ ...settings, email: 'shop@' }).success).toBe(false)
    expect(ShopSettingsSchema.safeParse({ ...settings, defaultMinStock: -1 }).success).toBe(false)
  })
})

describe('TaxIdSchema', () => {
  it.each(['12345678', '1234567890'])('accepts %s', (taxId) => {
    expect(TaxIdSchema.safeParse(taxId).success).toBe(true)
  })

  it.each(['1234567', '123456789', '12345678901', '1234 5678', 'АБ123456'])('refuses %s', (taxId) => {
    expect(TaxIdSchema.safeParse(taxId).success).toBe(false)
  })
})

describe('IbanSchema', () => {
  it('accepts a Ukrainian IBAN with a valid checksum', () => {
    expect(IbanSchema.safeParse('UA213223130000026007233566001').success).toBe(true)
  })

  it.each([
    ['a wrong checksum', 'UA213223130000026007233566002'],
    ['spaces', 'UA21 3223 1300 0002 6007 2335 6600 1'],
    ['lower case', 'ua213223130000026007233566001'],
    ['a foreign IBAN', 'DE89370400440532013000'],
    ['a short one', 'UA2132231300000260072335660'],
  ])('refuses %s', (_, iban) => {
    expect(IbanSchema.safeParse(iban).success).toBe(false)
  })
})
