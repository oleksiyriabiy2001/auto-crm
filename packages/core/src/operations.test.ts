import { describe, expect, it } from 'vitest'
import type { Operation } from './operations'
import { movementCapability, OperationSchema, requiredCapability } from './operations'
import { cancelMovementId, shiftId } from './shifts'

const envelope = {
  id: '01890a5d-ac96-774b-bcce-b302099a8060',
  clientTimestamp: '2026-11-21T10:00:00Z',
  deviceId: '01890a5d-ac96-774b-bcce-b302099a8061',
}
const productId = '01890a5d-ac96-774b-bcce-b302099a8062'
const categoryId = '01890a5d-ac96-774b-bcce-b302099a8065'
const tenantId = '01890a5d-ac96-774b-bcce-b302099a8066'
const registerId = '01890a5d-ac96-774b-bcce-b302099a8067'
const receiptId = '01890a5d-ac96-774b-bcce-b302099a8068'
const lineId = '01890a5d-ac96-774b-bcce-b302099a8069'

const openShift = (id = shiftId(registerId, '2026-12-12')) => ({
  ...envelope,
  type: 'shift.open',
  payload: { id, registerId, day: '2026-12-12', openingCashMinor: 50_000, currency: 'UAH', openedAt: '2026-12-12T06:00:00Z' },
})

const receiptLine = (fields: object = {}) => ({ id: lineId, productId, quantityDelta: -1, unitPriceMinor: 29_000, unitCostMinor: 18_000, ...fields })
const createReceipt = (fields: object = {}) => ({
  ...envelope,
  type: 'receipt.create',
  payload: {
    id: receiptId,
    shiftId: shiftId(registerId, '2026-12-12'),
    payments: { cashMinor: 29_000, cardMinor: 0, transferMinor: 0 },
    discountMinor: 0,
    currency: 'UAH',
    occurredAt: '2026-12-12T10:00:00Z',
    lines: [receiptLine()],
    ...fields,
  },
})

const productFields = {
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

const stockMove = (type: string, quantityDelta: number, note: string | null = null) => ({
  ...envelope,
  type: 'stock.move',
  payload: {
    id: '01890a5d-ac96-774b-bcce-b302099a8063',
    productId,
    type,
    quantityDelta,
    unitCostMinor: null,
    unitPriceMinor: 25_000,
    currency: 'UAH',
    note,
    occurredAt: '2026-11-21T10:00:00Z',
  },
})

const parse = (input: unknown): Operation => OperationSchema.parse(input)

describe('OperationSchema', () => {
  it('accepts a product create with barcodes', () => {
    const op = parse({
      ...envelope,
      type: 'product.create',
      payload: {
        id: productId,
        ...productFields,
        barcodes: [{ id: '01890a5d-ac96-774b-bcce-b302099a8064', barcode: '4820000000017', symbology: 'ean13' }],
      },
    })
    expect(op.type).toBe('product.create')
  })

  it('requires a base version on a product update', () => {
    const update = { ...envelope, type: 'product.update', payload: { id: productId, changes: { name: 'Нова назва' } } }
    expect(OperationSchema.safeParse(update).success).toBe(false)
    expect(OperationSchema.safeParse({ ...update, baseVersion: 3 }).success).toBe(true)
  })

  it('rejects an update that changes nothing', () => {
    const update = { ...envelope, type: 'product.update', baseVersion: 3, payload: { id: productId, changes: {} } }
    expect(OperationSchema.safeParse(update).success).toBe(false)
  })

  it('applies the movement rules to stock.move', () => {
    expect(OperationSchema.safeParse(stockMove('sale', -1)).success).toBe(true)
    expect(OperationSchema.safeParse(stockMove('sale', 1)).success).toBe(false)
    expect(OperationSchema.safeParse(stockMove('adjustment', 2)).success).toBe(false)
    expect(OperationSchema.safeParse(stockMove('adjustment', 2, 'Перерахунок')).success).toBe(true)
  })

  it('requires a base version on a product restore', () => {
    const restore = { ...envelope, type: 'product.restore', payload: { id: productId } }
    expect(OperationSchema.safeParse(restore).success).toBe(false)
    expect(OperationSchema.safeParse({ ...restore, baseVersion: 2 }).success).toBe(true)
  })

  it('accepts a category create, top-level or nested', () => {
    const create = (parentId: string | null) => ({
      ...envelope, type: 'category.create', payload: { id: categoryId, name: 'Оливи', parentId },
    })
    expect(OperationSchema.safeParse(create(null)).success).toBe(true)
    expect(OperationSchema.safeParse(create(productId)).success).toBe(true)
    expect(OperationSchema.safeParse({ ...create(null), payload: { id: categoryId, name: '', parentId: null } }).success).toBe(false)
  })

  it('requires a base version and a change on a category update', () => {
    const update = { ...envelope, type: 'category.update', payload: { id: categoryId, changes: { parentId: null } } }
    expect(OperationSchema.safeParse(update).success).toBe(false)
    expect(OperationSchema.safeParse({ ...update, baseVersion: 1 }).success).toBe(true)
    expect(OperationSchema.safeParse({ ...update, baseVersion: 1, payload: { id: categoryId, changes: {} } }).success).toBe(false)
  })

  it('rejects a category moved under itself', () => {
    const update = { ...envelope, type: 'category.update', baseVersion: 1, payload: { id: categoryId, changes: { parentId: categoryId } } }
    expect(OperationSchema.safeParse(update).success).toBe(false)
  })

  it('requires a base version on a category delete and restore', () => {
    for (const type of ['category.delete', 'category.restore']) {
      const op = { ...envelope, type, payload: { id: categoryId } }
      expect(OperationSchema.safeParse(op).success).toBe(false)
      expect(OperationSchema.safeParse({ ...op, baseVersion: 1 }).success).toBe(true)
    }
  })

  it('requires a base version and at least one change on a settings update', () => {
    const update = { ...envelope, type: 'settings.update', payload: { id: tenantId, changes: { phone: '+380 44 000 00 00' } } }
    expect(OperationSchema.safeParse(update).success).toBe(false)
    expect(OperationSchema.safeParse({ ...update, baseVersion: 1 }).success).toBe(true)
    expect(OperationSchema.safeParse({ ...update, baseVersion: 1, payload: { id: tenantId, changes: {} } }).success).toBe(false)
  })

  it('rejects a settings update with an invalid value', () => {
    const update = (changes: object) => ({ ...envelope, type: 'settings.update', baseVersion: 1, payload: { id: tenantId, changes } })
    expect(OperationSchema.safeParse(update({ iban: 'UA213223130000026007233566002' })).success).toBe(false)
    expect(OperationSchema.safeParse(update({ defaultMinStock: -1 })).success).toBe(false)
    expect(OperationSchema.safeParse(update({ displayName: null })).success).toBe(false)
    expect(OperationSchema.safeParse(update({ legalName: null })).success).toBe(true)
  })

  it('accepts a shift opened under the id its register and day give, and no other', () => {
    expect(OperationSchema.safeParse(openShift()).success).toBe(true)
    expect(OperationSchema.safeParse(openShift(shiftId(registerId, '2026-12-13'))).success).toBe(false)
    expect(OperationSchema.safeParse(openShift(receiptId)).success).toBe(false)
  })

  it('accepts a receipt with sale lines only', () => {
    expect(OperationSchema.safeParse(createReceipt()).success).toBe(true)
    expect(OperationSchema.safeParse(createReceipt({ lines: [] })).success).toBe(false)
    expect(OperationSchema.safeParse(createReceipt({ lines: [receiptLine({ quantityDelta: 1 })] })).success).toBe(false)
    expect(OperationSchema.safeParse(createReceipt({ lines: [receiptLine({ quantityDelta: 0 })] })).success).toBe(false)
    expect(OperationSchema.safeParse(createReceipt({ payments: { cashMinor: 29_000, cardMinor: 0 } })).success).toBe(false)
  })

  it('caps a receipt\'s discount at what its priced lines come to', () => {
    // One line at 290,00, one without a price.
    const lines = [receiptLine(), receiptLine({ id: receiptId.replace(/8$/, 'a'), unitPriceMinor: null })]
    const nothingDue = { cashMinor: 0, cardMinor: 0, transferMinor: 0 }
    expect(OperationSchema.safeParse(createReceipt({ lines, discountMinor: 29_000, payments: nothingDue })).success).toBe(true)
    expect(OperationSchema.safeParse(createReceipt({ lines, discountMinor: 29_001, payments: nothingDue })).success).toBe(false)
    expect(OperationSchema.safeParse(createReceipt({ discountMinor: -1 })).success).toBe(false)
    expect(OperationSchema.safeParse(createReceipt({ discountMinor: undefined })).success).toBe(false)
  })

  it('needs payments adding up to what is due, paid one way or in parts', () => {
    const payments = (cashMinor: number, cardMinor: number, transferMinor = 0) => ({ cashMinor, cardMinor, transferMinor })
    expect(OperationSchema.safeParse(createReceipt({ payments: payments(10_000, 19_000) })).success).toBe(true)
    expect(OperationSchema.safeParse(createReceipt({ payments: payments(0, 0, 29_000) })).success).toBe(true)
    expect(OperationSchema.safeParse(createReceipt({ payments: payments(10_000, 10_000) })).success).toBe(false)
    expect(OperationSchema.safeParse(createReceipt({ payments: payments(30_000, -1_000) })).success).toBe(false)
    // 290,00 less a 40,00 discount: 250,00 due.
    expect(OperationSchema.safeParse(createReceipt({ discountMinor: 4_000, payments: payments(25_000, 0) })).success).toBe(true)
    expect(OperationSchema.safeParse(createReceipt({ discountMinor: 4_000, payments: payments(29_000, 0) })).success).toBe(false)
  })

  it('accepts a refund bringing stock back, paid out any way, and needs every role\'s capability to sell', () => {
    const refund = (fields: object = {}) => ({
      ...envelope,
      type: 'refund.create',
      payload: {
        id: receiptId,
        shiftId: shiftId(registerId, '2026-12-12'),
        payments: { cashMinor: 25_000, cardMinor: 0, transferMinor: 0 },
        currency: 'UAH',
        occurredAt: '2026-12-12T12:00:00Z',
        lines: [{ id: lineId, productId, quantityDelta: 1, unitPriceMinor: 29_000, unitCostMinor: 18_000 }],
        ...fields,
      },
    })
    expect(requiredCapability(parse(refund()))).toBe('recordMovement')
    expect(OperationSchema.safeParse(refund({ payments: { cashMinor: 0, cardMinor: 0, transferMinor: 0 } })).success).toBe(true)
    expect(OperationSchema.safeParse(refund({ lines: [{ id: lineId, productId, quantityDelta: -1, unitPriceMinor: null, unitCostMinor: null }] })).success).toBe(false)
    expect(OperationSchema.safeParse(refund({ lines: [] })).success).toBe(false)
    expect(OperationSchema.safeParse(refund({ payments: { cashMinor: -1, cardMinor: 0, transferMinor: 0 } })).success).toBe(false)
    expect(OperationSchema.safeParse(refund({ lines: [{ id: receiptId, productId, quantityDelta: 1, unitPriceMinor: null, unitCostMinor: null }] })).success).toBe(false)
  })

  it('corrects a shift\'s cash, only for admins, and needs something to change', () => {
    const correct = (fields: object) => ({ ...envelope, type: 'shift.correct', payload: { id: shiftId(registerId, '2026-12-12'), ...fields } })
    expect(requiredCapability(parse(correct({ openingCashMinor: 40_000 })))).toBe('correctShifts')
    expect(OperationSchema.safeParse(correct({ closingCashMinor: 0 })).success).toBe(true)
    expect(OperationSchema.safeParse(correct({})).success).toBe(false)
    expect(OperationSchema.safeParse(correct({ openingCashMinor: -1 })).success).toBe(false)
  })

  it('corrects how a receipt was paid, only for admins', () => {
    const correct = { ...envelope, type: 'receipt.correctPayments', payload: { id: receiptId, payments: { cashMinor: 0, cardMinor: 29_000, transferMinor: 0 } } }
    expect(requiredCapability(parse(correct))).toBe('correctShifts')
  })

  it('cancels a receipt with lines whose ids come from its sales, only for admins', () => {
    const cancel = (line: object = {}) => ({
      ...envelope,
      type: 'receipt.cancel',
      payload: {
        id: receiptId,
        cancelledAt: '2026-12-12T15:00:00Z',
        occurredAt: '2026-12-12T10:00:00Z',
        currency: 'UAH',
        lines: [{ id: cancelMovementId(lineId), saleMovementId: lineId, productId, quantityDelta: 1, unitPriceMinor: 29_000, unitCostMinor: 18_000, ...line }],
      },
    })
    expect(requiredCapability(parse(cancel()))).toBe('correctShifts')
    expect(OperationSchema.safeParse(cancel({ id: productId })).success).toBe(false)
    expect(OperationSchema.safeParse(cancel({ quantityDelta: -1 })).success).toBe(false)
  })

  it('refuses a cancel movement recorded by hand', () => {
    expect(OperationSchema.safeParse(stockMove('cancel', 1)).success).toBe(false)
  })

  it('records cash put in or taken out, by every role, with a positive amount and a note', () => {
    const entry = (fields: object = {}) => ({
      ...envelope,
      type: 'cashEntry.create',
      payload: { id: receiptId, shiftId: shiftId(registerId, '2026-12-12'), kind: 'out', amountMinor: 5_000, note: 'Постачальнику', currency: 'UAH', occurredAt: '2026-12-12T12:00:00Z', ...fields },
    })
    expect(requiredCapability(parse(entry()))).toBe('workShifts')
    expect(OperationSchema.safeParse(entry({ amountMinor: 0 })).success).toBe(false)
    expect(OperationSchema.safeParse(entry({ note: '  ' })).success).toBe(false)
    expect(OperationSchema.safeParse(entry({ kind: 'move' })).success).toBe(false)
  })

  it('needs a distinct id for the receipt and each line', () => {
    expect(OperationSchema.safeParse(createReceipt({ lines: [receiptLine(), receiptLine()] })).success).toBe(false)
    expect(OperationSchema.safeParse(createReceipt({ lines: [receiptLine({ id: receiptId })] })).success).toBe(false)
  })

  it('requires a base version on register edits and deletes', () => {
    for (const [type, payload] of [['register.update', { id: registerId, changes: { name: 'Каса 2' } }], ['register.delete', { id: registerId }]] as const) {
      const op = { ...envelope, type, payload }
      expect(OperationSchema.safeParse(op).success).toBe(false)
      expect(OperationSchema.safeParse({ ...op, baseVersion: 1 }).success).toBe(true)
    }
  })

  it('rejects an unknown operation type', () => {
    expect(OperationSchema.safeParse({ ...envelope, type: 'product.merge', payload: { id: productId } }).success).toBe(false)
  })
})

describe('requiredCapability', () => {
  it.each([
    [{ ...envelope, type: 'product.create', payload: { id: productId, ...productFields, barcodes: [] } }, 'createProduct'],
    [{ ...envelope, type: 'product.update', baseVersion: 1, payload: { id: productId, changes: { isActive: false } } }, 'editProduct'],
    [{ ...envelope, type: 'product.delete', baseVersion: 1, payload: { id: productId } }, 'deleteProduct'],
    [{ ...envelope, type: 'product.restore', baseVersion: 2, payload: { id: productId } }, 'deleteProduct'],
    [{ ...envelope, type: 'barcode.add', payload: { id: productId, productId, barcode: '123', symbology: null } }, 'addBarcode'],
    [{ ...envelope, type: 'barcode.remove', payload: { id: productId } }, 'editProduct'],
    [{ ...envelope, type: 'category.create', payload: { id: categoryId, name: 'Оливи', parentId: null } }, 'manageCategories'],
    [{ ...envelope, type: 'category.update', baseVersion: 1, payload: { id: categoryId, changes: { name: 'Мастила' } } }, 'manageCategories'],
    [{ ...envelope, type: 'category.delete', baseVersion: 1, payload: { id: categoryId } }, 'manageCategories'],
    [{ ...envelope, type: 'category.restore', baseVersion: 2, payload: { id: categoryId } }, 'manageCategories'],
    [stockMove('receive', 1), 'recordMovement'],
    [stockMove('sale', -1), 'recordMovement'],
    [stockMove('consume', -1), 'recordMovement'],
    [stockMove('initial', 1), 'adjustStock'],
    [stockMove('adjustment', -1, 'Брак'), 'adjustStock'],
    [stockMove('write_off', -1), 'adjustStock'],
    [{ ...envelope, type: 'settings.update', baseVersion: 1, payload: { id: tenantId, changes: { defaultMinStock: 2 } } }, 'manageSettings'],
    [{ ...envelope, type: 'register.create', payload: { id: registerId, name: 'Каса 1' } }, 'manageRegisters'],
    [{ ...envelope, type: 'register.update', baseVersion: 1, payload: { id: registerId, changes: { name: 'Каса 2' } } }, 'manageRegisters'],
    [{ ...envelope, type: 'register.delete', baseVersion: 1, payload: { id: registerId } }, 'manageRegisters'],
    [openShift(), 'workShifts'],
    [{ ...envelope, type: 'shift.close', payload: { id: shiftId(registerId, '2026-12-12'), closingCashMinor: 0, closedAt: '2026-12-12T18:00:00Z' } }, 'workShifts'],
    [createReceipt(), 'recordMovement'],
  ])('%#: needs %s', (input, capability) => {
    expect(requiredCapability(parse(input))).toBe(capability)
  })
})

describe('movementCapability', () => {
  it('lets every role receive, sell and consume, and only admins adjust, write off or set a starting count', () => {
    expect(movementCapability('receive')).toBe('recordMovement')
    expect(movementCapability('write_off')).toBe('adjustStock')
  })

  it('lets every role take a return back', () => {
    expect(movementCapability('return')).toBe('recordMovement')
  })
})
